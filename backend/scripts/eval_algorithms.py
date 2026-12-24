#!/usr/bin/env python3
"""离线仿真评估脚本：对比基线算法 vs 本文算法（供毕设论文实验章节直接引用）。

运行：
    cd backend && .venv/bin/python scripts/eval_algorithms.py
可选环境变量：EVAL_DB（默认 backend/word_pk.db）、EVAL_SEEDS（默认 20）、EVAL_PROFILES（默认 40）

一、对战匹配算法评估（纯仿真，不依赖数据库/模型）
    模拟 1 小时 600 名玩家随机到达（Elo 分 ~ N(1200, 150)），对比：
      A. FIFO：先来后到，两人就配（不看分差）
      B. 固定窗口 ±100：只和分差≤100 的人配，先来先配
      C. 本文：Elo 分 + 扩展窗口 min(400, 100+10t) + 来源偏好 + 等待优先代价
    指标：人类匹配率、平均等待秒数、平均分差 |ΔElo|、AI 兜底率（等满 30 秒没匹配到人）。
二、错题本个性化词库评估（读取真实词库，模拟 40 组错题画像）
    对比：随机同等级选词 / 旧版前缀后缀相似度+随机扰动 / 本文多因子+MMR。
    指标：与错题的最大词形相似度（越高越相关）、与错题平均词频的难度差 |Δzipf|（越低越贴合）、
          所选强化词两两相似度（越低越不重复）、等级分布对齐度（越高越贴合错题等级分布）。
"""
from __future__ import annotations

import json
import math
import os
import random
import sqlite3
import statistics
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from src.services.recommend_service import (  # noqa: E402
    DEFAULT_PARAMS,
    level_quotas,
    select_personalized_words,
    word_similarity,
    zipf_of,
)

DB_PATH = Path(os.environ.get("EVAL_DB", str(BACKEND_DIR / "word_pk.db")))


# ============================================================ 一、匹配仿真

def _window(wait_seconds: float) -> float:
    return min(400.0, 100.0 + 10.0 * max(0.0, wait_seconds))


def _simulate_matchmaking(seed: int, strategy: str, n_players: int = 600,
                          duration: int = 3600, fallback_seconds: float = 30.0) -> dict:
    rng = random.Random(seed)
    arrivals: dict[int, list[dict]] = {}
    modes = ["official"] * 6 + ["mistakes"] * 2 + ["custom", "mixed"]
    for _ in range(n_players):
        t = int(rng.random() * duration)
        rating = max(800.0, min(1600.0, rng.gauss(1200.0, 150.0)))
        arrivals.setdefault(t, []).append({
            "rating": rating,
            "mode": rng.choice(modes),
            "joined": float(t),
        })

    queue: list[dict] = []
    pairs: list[tuple[dict, dict, float]] = []
    fallback_count = 0

    for t in range(duration + 1):
        now = float(t)
        queue.extend(arrivals.get(t, []))

        if strategy == "fifo":
            while len(queue) >= 2:
                a = queue.pop(0)
                b = queue.pop(0)
                pairs.append((a, b, now))
        elif strategy == "fixed":
            changed = True
            while changed:
                changed = False
                for i in range(len(queue)):
                    for j in range(i + 1, len(queue)):
                        if abs(queue[i]["rating"] - queue[j]["rating"]) <= 100.0:
                            a = queue.pop(j)
                            b = queue.pop(i)
                            pairs.append((a, b, now))
                            changed = True
                            break
                    if changed:
                        break
        else:  # proposed
            while True:
                best = None
                for i in range(len(queue)):
                    for j in range(i + 1, len(queue)):
                        a, b = queue[i], queue[j]
                        wa, wb = now - a["joined"], now - b["joined"]
                        allowed = min(400.0, max(_window(wa), _window(wb)))
                        diff = abs(a["rating"] - b["rating"])
                        if diff > allowed:
                            continue
                        cost = diff
                        if a["mode"] != b["mode"]:
                            cost += 40.0
                        cost -= 0.2 * min(max(wa, wb), 60.0)
                        if best is None or cost < best[0]:
                            best = (cost, i, j)
                if best is None:
                    break
                _, i, j = best
                a = queue.pop(j)
                b = queue.pop(i)
                pairs.append((a, b, now))

        if strategy != "fifo":
            remain = []
            for entry in queue:
                if now - entry["joined"] >= fallback_seconds:
                    fallback_count += 1
                else:
                    remain.append(entry)
            queue = remain

    # 仿真结束仍没配上的人也记入 AI 兜底
    fallback_count += len(queue)

    waits = [match_t - a["joined"] for a, b, match_t in pairs]
    gaps = [abs(a["rating"] - b["rating"]) for a, b, _ in pairs]
    human_matched = len(pairs) * 2
    return {
        "human_match_rate": human_matched / n_players,
        "avg_wait_seconds": statistics.mean(waits) if waits else 0.0,
        "avg_rating_gap": statistics.mean(gaps) if gaps else 0.0,
        "ai_fallback_rate": fallback_count / n_players,
    }


def evaluate_matchmaking(seeds: int = 20) -> dict:
    out = {}
    for strategy, label in [("fifo", "FIFO 先来先配"), ("fixed", "固定窗口 ±100"), ("proposed", "本文 Elo+扩展窗口")]:
        runs = [_simulate_matchmaking(seed, strategy) for seed in range(seeds)]
        out[label] = {
            "human_match_rate": round(statistics.mean(r["human_match_rate"] for r in runs), 3),
            "avg_wait_seconds": round(statistics.mean(r["avg_wait_seconds"] for r in runs), 1),
            "avg_rating_gap": round(statistics.mean(r["avg_rating_gap"] for r in runs), 1),
            "ai_fallback_rate": round(statistics.mean(r["ai_fallback_rate"] for r in runs), 3),
        }
    return out


# ============================================================ 二、个性化推荐评估

def _legacy_similarity(candidate: str, anchors: list[str]) -> float:
    """旧版 _similarity：共同前后缀/包含关系打分（复现改造前逻辑做对照）。"""
    best = 0.0
    cw = candidate.lower()
    for anchor in anchors:
        aw = anchor.lower()
        prefix = 0
        for a, b in zip(cw, aw):
            if a == b:
                prefix += 1
            else:
                break
        if prefix >= 3:
            best = max(best, min(prefix, 6) * 1.0)
        suffix = 0
        for a, b in zip(reversed(cw), reversed(aw)):
            if a == b:
                suffix += 1
            else:
                break
        if suffix >= 3:
            best = max(best, min(suffix, 5) * 0.6)
        if (cw in aw or aw in cw) and abs(len(cw) - len(aw)) <= 3:
            best = max(best, 2.0)
    return best


def _load_words() -> list[dict]:
    con = sqlite3.connect(str(DB_PATH))
    try:
        rows = con.execute(
            "SELECT id, word, level FROM words WHERE category IS NULL OR category != 'CUSTOM'"
        ).fetchall()
    finally:
        con.close()
    return [{"id": int(i), "word": str(w).lower(), "level": int(lv or 1)} for i, w, lv in rows]


def _baseline_select(candidates: list[dict], anchor_words: list[str], quotas: dict[int, int],
                     rng: random.Random, legacy: bool) -> list[dict]:
    by_level: dict[int, list[dict]] = {}
    for c in candidates:
        by_level.setdefault(c["level"], []).append(c)
    picked: list[dict] = []
    for level, quota in quotas.items():
        pool = by_level.get(level, [])
        if not pool or quota <= 0:
            continue
        if legacy:
            scored = []
            for c in pool:
                scored.append((_legacy_similarity(c["word"], anchor_words) + rng.random() * 1.5, c))
            scored.sort(key=lambda x: -x[0])
            picked.extend(c for _, c in scored[:quota])
        else:
            picked.extend(rng.sample(pool, min(quota, len(pool))))
    return picked


def _evaluate_selection(selected: list[dict], anchor_words: list[str], target_zipf: float,
                        anchor_level_dist: dict[int, int]) -> dict:
    if not selected:
        return {"similarity": 0.0, "difficulty_gap": 0.0, "diversity": 0.0, "level_align": 0.0}
    sims = [max(word_similarity(c["word"], a) for a in anchor_words) for c in selected]
    diffs = [abs(zipf_of(c["word"]) - target_zipf) for c in selected]
    pair_sims = []
    for i in range(len(selected)):
        for j in range(i + 1, len(selected)):
            pair_sims.append(word_similarity(selected[i]["word"], selected[j]["word"]))
    n = len(selected)
    sel_dist: dict[int, int] = {}
    for c in selected:
        sel_dist[c["level"]] = sel_dist.get(c["level"], 0) + 1
    # 等级分布重叠度（Bhattacharyya 系数：0~1，1 表示分布完全一致）
    align = 0.0
    for level in set(anchor_level_dist) | set(sel_dist):
        pa = anchor_level_dist.get(level, 0) / max(1, sum(anchor_level_dist.values()))
        pb = sel_dist.get(level, 0) / n
        align += math.sqrt(pa * pb)
    return {
        "similarity": statistics.mean(sims),
        "difficulty_gap": statistics.mean(diffs),
        "diversity": statistics.mean(pair_sims) if pair_sims else 0.0,
        "level_align": align,
    }


def evaluate_recommendation(profiles: int = 40) -> dict:
    words = _load_words()
    rng = random.Random(2026)
    fresh_slots = 12
    anchor_size = 8
    level_pool = {lv: [w for w in words if w["level"] == lv] for lv in (1, 2, 3, 4, 5)}

    collected: dict[str, list[dict]] = {"随机同等级": [], "旧版形近+随机": [], "本文多因子+MMR": []}

    for _ in range(profiles):
        levels = [rng.choice([1, 2, 2, 3, 3, 3, 4, 5]) for _ in range(anchor_size)]
        anchors_rows = []
        anchor_ids = set()
        for lv in levels:
            pool = level_pool.get(lv) or words
            cand = rng.choice(pool)
            if cand["id"] in anchor_ids:
                continue
            anchor_ids.add(cand["id"])
            wrong_count = rng.randint(1, 5)
            weight = (1.0 + 0.5 * math.log1p(wrong_count)) * 1.3
            anchors_rows.append({
                "id": cand["id"], "word": cand["word"], "level": lv,
                "wrong_count": wrong_count, "weight": round(weight, 3),
            })

        anchor_words = [a["word"] for a in anchors_rows]
        target_zipf = sum(zipf_of(a["word"]) * a["weight"] for a in anchors_rows) / sum(a["weight"] for a in anchors_rows)
        level_weights: dict[int, float] = {}
        anchor_level_dist: dict[int, int] = {}
        for a in anchors_rows:
            level_weights[a["level"]] = level_weights.get(a["level"], 0.0) + a["weight"]
            anchor_level_dist[a["level"]] = anchor_level_dist.get(a["level"], 0) + 1
        quotas = level_quotas({lv: int(round(w * 10)) for lv, w in level_weights.items()}, fresh_slots)
        candidates = [w for w in words if w["id"] not in anchor_ids]

        random_pick = _baseline_select(candidates, anchor_words, quotas, random.Random(rng.randint(0, 10**9)), legacy=False)
        legacy_pick = _baseline_select(candidates, anchor_words, quotas, random.Random(rng.randint(0, 10**9)), legacy=True)
        new_pick = select_personalized_words(candidates, anchors_rows, quotas, target_zipf, rng=random.Random(0))

        collected["随机同等级"].append(_evaluate_selection(random_pick, anchor_words, target_zipf, anchor_level_dist))
        collected["旧版形近+随机"].append(_evaluate_selection(legacy_pick, anchor_words, target_zipf, anchor_level_dist))
        collected["本文多因子+MMR"].append(_evaluate_selection(new_pick, anchor_words, target_zipf, anchor_level_dist))

    result = {}
    for name, rows in collected.items():
        result[name] = {
            key: round(statistics.mean(r[key] for r in rows), 3)
            for key in ("similarity", "difficulty_gap", "diversity", "level_align")
        }
    return result


def _print_markdown(result: dict) -> None:
    print("\n### 1. 对战匹配算法仿真（600 玩家/小时，20 次随机种子）\n")
    print("| 策略 | 人类匹配率 | 平均等待(s) | 平均分差 |ΔElo| | AI 兜底率 |")
    print("|---|---|---|---|---|")
    for name, m in result["matchmaking"].items():
        print(f"| {name} | {m['human_match_rate']*100:.1f}% | {m['avg_wait_seconds']} | "
              f"{m['avg_rating_gap']} | {m['ai_fallback_rate']*100:.1f}% |")

    print("\n### 2. 错题本个性化词库评估（真实词库，40 组模拟错题画像，12 个强化词/组）\n")
    print("| 方法 | 与错题相似度↑ | 难度差 |Δzipf|↓ | 词间重复度↓ | 等级对齐度↑ |")
    print("|---|---|---|---|---|")
    for name, m in result["recommendation"].items():
        print(f"| {name} | {m['similarity']} | {m['difficulty_gap']} | {m['diversity']} | {m['level_align']} |")
    print()


def main():
    seeds = int(os.environ.get("EVAL_SEEDS", "20"))
    profiles = int(os.environ.get("EVAL_PROFILES", "40"))
    result = {
        "matchmaking": evaluate_matchmaking(seeds),
        "recommendation": evaluate_recommendation(profiles),
    }
    _print_markdown(result)
    if "--json" in sys.argv:
        print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()