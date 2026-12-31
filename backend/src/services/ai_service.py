"""本地大模型调用封装（OpenAI 兼容接口）。

支持 Ollama（默认 11434 端口）或本地 MLX / mlx_vlm.server（8082 端口）等推理服务；
默认使用 Qwen3.5-4B，不再常驻 0.8B 小模型；
所有调用都带超时与降级：模型服务未启动或超时，AI 对手会退化为规则出题，保证对局不中断。
"""
from __future__ import annotations

import json
import os
import random
import re
import time
import urllib.error
import urllib.request

AI_BASE_URL = os.getenv("AI_LLM_BASE_URL", "http://127.0.0.1:8082/v1").rstrip("/")
AI_MODEL = os.getenv("AI_LLM_MODEL", "mlx-community/Qwen3.5-4B-MLX-4bit")
AI_ENABLED = os.getenv("AI_LLM_ENABLED", "1") not in ("0", "false", "False")

LETTERS = "ABCD"

# AI 对手等级：think_seconds 是“思考耗时”，slip_rate 是“手滑概率”。
# 等级越高：思考越快（时间加成更高）、手滑越少。
AI_LEVELS = {
    1: {"level": 1, "name": "青铜陪练", "title": "见习词灵", "think_seconds": 6.5, "slip_rate": 0.35,
        "desc": "刚学会背单词的小词灵，会慢半拍，偶尔看走眼"},
    2: {"level": 2, "name": "白银学徒", "title": "学徒词灵", "think_seconds": 5.0, "slip_rate": 0.25,
        "desc": "认真预习过的学徒，速度一般，偶尔失误"},
    3: {"level": 3, "name": "黄金词灵", "title": "黄金词灵", "think_seconds": 3.6, "slip_rate": 0.12,
        "desc": "词汇扎实的对手，反应较快，失误很少"},
    4: {"level": 4, "name": "铂金考官", "title": "铂金考官", "think_seconds": 2.3, "slip_rate": 0.05,
        "desc": "出题老师级别的考官，又快又准"},
    5: {"level": 5, "name": "钻石词魔", "title": "钻石词魔", "think_seconds": 1.0, "slip_rate": 0.0,
        "desc": "几乎秒答的最终 Boss，想赢只能比他更快更准"},
}

_status_cache: dict = {"at": 0.0, "value": None}


def _engine_label(base_url: str) -> str:
    """根据服务地址推断推理引擎名称，避免状态页把 Ollama 误标成 MLX。"""
    lowered = (base_url or "").lower()
    if ":11434" in lowered or "ollama" in lowered:
        return "Ollama (OpenAI 兼容接口)"
    if ":8082" in lowered:
        return "MLX (mlx_vlm.server)"
    if "mlx" in lowered or ":8081" in lowered:
        return "MLX (mlx_lm.server)"
    return "本地 OpenAI 兼容服务"


def _request_json(method: str, path: str, payload: dict | None = None, timeout: float = 20.0) -> dict:
    url = f"{AI_BASE_URL}{path}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={"Content-Type": "application/json", "Authorization": "Bearer local"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def get_ai_status(force: bool = False) -> dict:
    """探测本地模型服务是否在线，结果缓存 5 秒避免每回合都探测。"""
    now = time.time()
    if not force and _status_cache["value"] and now - _status_cache["at"] < 5:
        return _status_cache["value"]

    result = {
        "online": False,
        "enabled": AI_ENABLED,
        "engine": _engine_label(AI_BASE_URL),
        "base_url": AI_BASE_URL,
        "model": AI_MODEL,
        "models": [],
    }
    if AI_ENABLED:
        try:
            data = _request_json("GET", "/models", timeout=1.2)
            ids = [item.get("id", "") for item in data.get("data", [])]
            result["online"] = bool(ids) or bool(data.get("data"))
            result["models"] = ids
            preferred = next((item for item in ids if item == AI_MODEL), None)
            if not preferred:
                preferred = next((item for item in ids if "4B" in item.upper()), None)
            result["model"] = preferred or (ids[0] if ids else AI_MODEL)
        except Exception:
            result["online"] = False

    _status_cache.update({"at": now, "value": result})
    return result


def chat(messages: list[dict], max_tokens: int = 16, temperature: float = 0.0, timeout: float = 12.0) -> tuple[str, int]:
    """调用本地模型，返回 (文本, 耗时毫秒)。失败抛异常，由上层决定降级。"""
    started = time.perf_counter()
    payload = {
        "model": AI_MODEL,
        "messages": messages,
        "max_tokens": max_tokens,
        "temperature": temperature,
        # Qwen3.5 默认会先输出思考过程；答题场景关闭思考，0.1 秒级秒回
        "chat_template_kwargs": {"enable_thinking": False},
        "reasoning_effort": "none",
    }
    data = _request_json("POST", "/chat/completions", payload, timeout=timeout)
    latency_ms = int((time.perf_counter() - started) * 1000)
    message = data["choices"][0]["message"]
    content = message.get("content") or ""
    return content.strip(), latency_ms


def parse_choice_index(text: str, options: list[str]) -> int | None:
    """把模型输出解析成 0-3 的选项下标，解析失败返回 None。"""
    if not text:
        return None
    match = re.search(r"[A-Da-d]", text)
    if match:
        return LETTERS.index(match.group(0).upper())
    for index, option in enumerate(options):
        if option and option in text:
            return index
    return None


def ask_ai_choice(word: str, options: list[str], timeout: float = 10.0) -> dict:
    """让本地模型做一道单词选择题。

    返回: {index, latency_ms, source, raw}
      - source = "llm"     模型正常作答
      - source = "fallback" 模型不可用/超时/输出无法解析，使用规则兜底
    """
    letters_line = "\n".join(f"{LETTERS[i]}. {option}" for i, option in enumerate(options))
    messages = [
        {
            "role": "system",
            "content": "你是英语单词选择题答题器。必须从 A/B/C/D 中选出正确的中文释义，只输出一个大写字母，不要解释。",
        },
        {
            "role": "user",
            "content": f"单词：{word}\n选项：\n{letters_line}\n请只输出正确选项的字母。",
        },
    ]

    if AI_ENABLED:
        try:
            text, latency = chat(messages, max_tokens=4, temperature=0.0, timeout=timeout)
            index = parse_choice_index(text, options)
            if index is not None and 0 <= index < len(options):
                return {"index": index, "latency_ms": latency, "source": "llm", "raw": text}
            return {"index": random.randrange(len(options)), "latency_ms": latency, "source": "fallback", "raw": text}
        except Exception as exc:  # 模型服务没开、超时等
            return {"index": random.randrange(len(options)), "latency_ms": 0, "source": "fallback", "raw": str(exc)[:120]}

    return {"index": random.randrange(len(options)), "latency_ms": 0, "source": "fallback", "raw": "disabled"}


_COMMENTS = {
    "win": [
        "这一局你比我稳，下一把我可要认真了！",
        "被你先答对了，哼，下把我不手下留情了！",
        "厉害厉害，这波操作我认输，再来一局？",
        "这次算你赢，词汇量确实在线！",
    ],
    "lose": [
        "承让啦，再练几轮你一定能追上我～",
        "嘿嘿，这一局我先拿下了，继续加油！",
        "速度再快一点，下次就轮到你了！",
        "别灰心，回去多刷几遍词库再来挑战我吧！",
    ],
    "draw": [
        "势均力敌的一局，再来一局分个高下吧！",
        "打平了？不存在的，下一局一定分出胜负！",
        "旗鼓相当啊，再战一局！",
    ],
}


def generate_comment(who: str, result: str, user_score: int, ai_score: int, correct: int, total: int, timeout: float = 6.0) -> str:
    """赛后一句点评。

    小模型自由发挥中文容易跑偏，这里改用精选台词库，质量稳定、零延迟。
    """
    pool = _COMMENTS.get(result, _COMMENTS["draw"])
    return random.choice(pool)