#!/usr/bin/env python3
"""word-pk 官方词库持续生成常驻进程。

用法（推荐通过 wordgen.sh 控制）：
  python scripts/wordgen_daemon.py            # 常驻循环
  WORDGEN_ONCE=1 python scripts/wordgen_daemon.py   # 只跑一批就退出（调试/试跑）
  python scripts/wordgen_daemon.py --status   # 查看进度

控制方式：
  - 同目录 wordgen/pause.flag 存在时暂停（每 2 秒检查一次）
  - 同目录 wordgen/stop.flag 存在时优雅退出
  - SIGTERM/SIGINT 也优雅退出（会先写完当前批次）

状态写在 wordgen/state.json，重启后会自动续跑（候选池按数据库现有单词重新过滤，
不会重复插入；新词等级按词频映射到 Lv1~Lv5，与现有词库难度分布对齐）。
"""
from __future__ import annotations

import json
import os
import signal
import sqlite3
import sys
import time
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from scripts import wordgen  # noqa: E402

DB_PATH = Path(os.getenv("WORDGEN_DB", str(BACKEND_DIR / "word_pk.db"))).resolve()
STATE_DIR = Path(os.getenv("WORDGEN_DIR", str(BACKEND_DIR / "wordgen"))).resolve()
STATE_FILE = STATE_DIR / "state.json"
PID_FILE = STATE_DIR / "daemon.pid"
PAUSE_FLAG = STATE_DIR / "pause.flag"
STOP_FLAG = STATE_DIR / "stop.flag"
LOG_FILE = STATE_DIR / "daemon.log"

BATCH_SIZE = wordgen.BATCH_SIZE
INTERVAL = float(os.getenv("WORDGEN_INTERVAL", "8"))  # 每批完成后的休息秒数，给拍照识别/对战让路
ERROR_SLEEP = float(os.getenv("WORDGEN_ERROR_SLEEP", "15"))
SCAN_LIMIT = wordgen.SCAN_LIMIT
MAX_SCAN_LIMIT = 800000

_stop_requested = False


def log(message: str) -> None:
    line = f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {message}"
    print(line, flush=True)


def _now() -> str:
    return time.strftime("%Y-%m-%d %H:%M:%S")


def _handle_signal(signum, _frame):
    global _stop_requested
    _stop_requested = True
    log(f"收到信号 {signum}，当前批次结束后退出")


def load_state() -> dict:
    try:
        if STATE_FILE.exists():
            data = json.loads(STATE_FILE.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
    except Exception:
        pass
    return {}


def save_state(state: dict) -> None:
    state["updated_at"] = _now()
    tmp = STATE_FILE.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, STATE_FILE)


def _pid_alive(pid: int | None) -> bool:
    if not pid:
        return False
    try:
        os.kill(int(pid), 0)
        return True
    except Exception:
        return False


def print_status() -> None:
    state = load_state()
    pid = None
    try:
        pid = int(PID_FILE.read_text().strip())
    except Exception:
        pid = None
    alive = _pid_alive(pid) if pid else False
    if not alive:
        try:
            pid = int(state.get("pid") or 0) or None
            alive = _pid_alive(pid)
        except Exception:
            alive = False

    stats = wordgen.db_stats(DB_PATH) if DB_PATH.exists() else {}
    print("word-pk 词库生成器状态")
    print(f"  运行状态 : {'运行中' if alive else '未运行'}" + ("（已暂停）" if PAUSE_FLAG.exists() else ""))
    print(f"  进程 PID : {pid if alive else '-'}")
    print(f"  模型     : {state.get('model') or wordgen.LLM_MODEL} @ {wordgen.LLM_BASE_URL}")
    print(f"  开始时间 : {state.get('started_at', '-')}")
    print(f"  最近更新 : {state.get('updated_at', '-')}")
    added_by_level = state.get("added_by_level") or {}
    print(f"  本次累计生成 : {state.get('added_total', 0)} 词"
          f"（Lv1 {added_by_level.get('1', 0)} / Lv2 {added_by_level.get('2', 0)} / "
          f"Lv3 {added_by_level.get('3', 0)} / Lv4 {added_by_level.get('4', 0)} / Lv5 {added_by_level.get('5', 0)}）")
    print(f"  批次/跳过/失败 : 批 {state.get('batches', 0)} / 跳过 {state.get('skipped', 0)} / 错误 {state.get('errors', 0)}")
    if stats:
        print(f"  数据库官方词库 : {stats.get('official_total')} 词"
              f"（Lv1 {stats['official_by_level'].get('1', 0)} / Lv2 {stats['official_by_level'].get('2', 0)} / "
              f"Lv3 {stats['official_by_level'].get('3', 0)} / Lv4 {stats['official_by_level'].get('4', 0)} / "
              f"Lv5 {stats['official_by_level'].get('5', 0)}）")
    recent = state.get("last_batch") or []
    if recent:
        print("  最近一批 : " + ", ".join(f"{item['word']}(Lv{item['level']})" for item in recent))
    if state.get("last_error"):
        print(f"  最近错误 : {state['last_error']}")


def _sleep(seconds: float) -> bool:
    """分片睡眠，期间响应暂停/停止；返回 True 表示被暂停或停止打断。"""
    deadline = time.time() + max(0.0, seconds)
    while time.time() < deadline:
        if _stop_requested or STOP_FLAG.exists():
            return True
        if PAUSE_FLAG.exists():
            return True
        time.sleep(min(1.0, max(0.05, deadline - time.time())))
    return False


def _level_for_batch(candidates: list[dict], word: str) -> int:
    for item in candidates:
        if item["word"] == word:
            return wordgen.level_for_zipf(float(item.get("zipf", 3.0)))
    return 5


def main() -> int:
    once = os.getenv("WORDGEN_ONCE", "0") == "1"
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    if not DB_PATH.exists():
        print(f"数据库不存在：{DB_PATH}", file=sys.stderr)
        return 1

    if once:
        log(f"单批试跑模式 | db={DB_PATH} batch={BATCH_SIZE} model={wordgen.LLM_MODEL}@{wordgen.LLM_BASE_URL}")
    else:
        if STOP_FLAG.exists():
            STOP_FLAG.unlink()
        PID_FILE.write_text(str(os.getpid()), encoding="utf-8")
        signal.signal(signal.SIGTERM, _handle_signal)
        signal.signal(signal.SIGINT, _handle_signal)
        log(f"常驻生成器启动 pid={os.getpid()} | db={DB_PATH} batch={BATCH_SIZE} interval={INTERVAL}s "
            f"model={wordgen.LLM_MODEL}@{wordgen.LLM_BASE_URL}")

    state = load_state()
    state.update({
        "status": "running",
        "pid": os.getpid(),
        "started_at": state.get("started_at") or _now(),
        "model": wordgen.LLM_MODEL,
        "llm_base_url": wordgen.LLM_BASE_URL,
        "batch_size": BATCH_SIZE,
        "interval_seconds": INTERVAL,
        "added_total": int(state.get("added_total", 0) or 0),
        "added_by_level": state.get("added_by_level") or {str(lv): 0 for lv in wordgen.LEVELS},
        "batches": int(state.get("batches", 0) or 0),
        "skipped": int(state.get("skipped", 0) or 0),
        "errors": int(state.get("errors", 0) or 0),
               "last_error": state.get("last_error"),
    })
    for lv in wordgen.LEVELS:
        state["added_by_level"].setdefault(str(lv), 0)
    stats = wordgen.db_stats(DB_PATH)
    state["db"] = stats
    save_state(state)

    log("正在构建候选词池（wordfreq 词频 + WordNet 词表过滤，约需几秒）...")
    scan_limit = SCAN_LIMIT
    candidates = wordgen.build_candidates(DB_PATH, scan_limit)
    cursor = 0
    log(f"候选词池就绪：{len(candidates)} 个未收录真词（scan_limit={scan_limit}, min_zipf={wordgen.MIN_ZIPF}）")

    try:
        while not _stop_requested and not STOP_FLAG.exists():
            if PAUSE_FLAG.exists():
                state["status"] = "paused"
                save_state(state)
                time.sleep(2)
                continue

            if cursor >= len(candidates):
                if scan_limit < MAX_SCAN_LIMIT:
                    scan_limit = min(MAX_SCAN_LIMIT, scan_limit * 2)
                    candidates = wordgen.build_candidates(DB_PATH, scan_limit)
                    cursor = 0
                    log(f"候选词池用完，扩大到 scan_limit={scan_limit} 重新扫描，得到 {len(candidates)} 个候选词")
                    if candidates:
                        continue
                state["status"] = "waiting_candidates"
                save_state(state)
                log("词频库里能挖的真词暂时都收录完了，5 分钟后重试（新词/阈值变化后可继续）")
                time.sleep(300)
                continue

            batch = candidates[cursor:cursor + BATCH_SIZE]
            words = [item["word"] for item in batch]
            state["status"] = "running"
            save_state(state)

            try:
                results = wordgen.generate_batch(words, log=log)
            except wordgen.LLMUnavailableError as exc:
                state["status"] = "waiting_model"
                state["errors"] = int(state.get("errors", 0)) + 1
                state["last_error"] = str(exc)[:300]
                save_state(state)
                log(f"[error] {exc}；{ERROR_SLEEP:.0f} 秒后重试同一批，不丢词")
                if once:
                    return 1
                _sleep(ERROR_SLEEP)
                continue
            except Exception as exc:  # 意外异常：不退出常驻进程
                state["errors"] = int(state.get("errors", 0)) + 1
                state["last_error"] = f"{type(exc).__name__}: {exc}"[:300]
                save_state(state)
                log(f"[error] 生成批次异常：{state['last_error']}")
                if once:
                    return 1
                _sleep(ERROR_SLEEP)
                continue

            cursor += len(batch)

            entries: list[dict] = []
            for word in words:
                data = results.get(word)
                if not data:
                    continue
                level = _level_for_batch(batch, word)
                entries.append({
                    "word": word,
                    "meaning": data["meaning"],
                    "phonetic": data.get("phonetic") or None,
                    "example": data.get("example") or "",
                    "level": level,
                    "category": wordgen.CATEGORY_BY_LEVEL[level],
                })

            inserted = wordgen.insert_words(DB_PATH, entries)
            # 只有真正插入成功的才算进等级统计（并发/查重导致没插进去的不计）
            inserted_words = {e["word"] for e in entries}
            for item in entries:
                lv_key = str(item["level"])
                state["added_by_level"][lv_key] = int(state["added_by_level"].get(lv_key, 0)) + 1
            state["added_total"] = int(state.get("added_total", 0)) + inserted
            state["batches"] = int(state.get("batches", 0)) + 1
            state["skipped"] = int(state.get("skipped", 0)) + (len(batch) - len(entries))
            state["last_batch"] = entries
            state["last_error"] = None
            state["status"] = "running"
            state["db"] = wordgen.db_stats(DB_PATH)
            save_state(state)

            brief = ", ".join(f"{e['word']}(Lv{e['level']}:{e['meaning'][:10]})" for e in entries)
            log(f"第 {state['batches']} 批：候选 {len(words)} 词 → 合格 {len(entries)} → 入库 {inserted} | "
                f"本次累计 {state['added_total']} | 官方词库共 {state['db']['official_total']} | {brief}")

            if once:
                print(json.dumps({"batch": state["batches"], "inserted": inserted, "entries": entries},
                                 ensure_ascii=False, indent=2))
                return 0

            if _sleep(INTERVAL):
                continue

    finally:
        state["status"] = "stopped" if not PAUSE_FLAG.exists() else "paused"
        save_state(state)
        if not once:
            try:
                if PID_FILE.exists() and PID_FILE.read_text().strip() == str(os.getpid()):
                    PID_FILE.unlink()
            except Exception:
                pass
            log("常驻生成器已退出")
    return 0


if __name__ == "__main__":
    if "--status" in sys.argv:
        print_status()
    else:
        sys.exit(main())