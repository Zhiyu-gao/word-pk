"""手写错题本 / 生词本拍照识别服务。

调用本地多模态模型 Qwen3.5-4B-MLX-4bit（mlx_vlm.server，OpenAI 兼容接口，默认 8082 端口；
Qwen3.5-4B 自带视觉编码器，可直接读图），
把一张手写笔记本照片识别成 [{word, meaning}] 列表，再用本地 5000 词词库做纠错与难度对齐。

部署到 Linux 服务器时，只要把 OCR_LLM_BASE_URL 指向任意兼容 /v1/chat/completions 且支持
image_url（base64 data URL）的视觉模型服务（vLLM / Ollama / llama.cpp server 等）即可。
"""
from __future__ import annotations

import base64
import difflib
import io
import json
import os
import re
import time
import urllib.error
import urllib.request

from sqlalchemy import func
from sqlalchemy.orm import Session

from ..models.word import Word

OCR_BASE_URL = os.getenv("OCR_LLM_BASE_URL", "http://127.0.0.1:8082/v1").rstrip("/")
OCR_MODEL = os.getenv("OCR_LLM_MODEL", "mlx-community/Qwen3.5-4B-MLX-4bit")
OCR_ENABLED = os.getenv("OCR_LLM_ENABLED", "1") not in ("0", "false", "False")
OCR_TIMEOUT = float(os.getenv("OCR_LLM_TIMEOUT", "120"))
MAX_IMAGE_BYTES = 12 * 1024 * 1024  # 单张图片最大 12MB
MAX_WORDS = 80  # 一次最多返回 80 个词，防止一页认出一大堆
MAX_IMAGE_SIDE = 1600  # 长边超过 1600 像素就缩小：省 token、提速、不丢可读性

_IMAGE_SIGNATURES = (
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"\x89PNG\r\n\x1a\n", "image/png"),
    (b"RIFF", "image/webp"),
    (b"BM", "image/bmp"),
    (b"GIF8", "image/gif"),
)

PROMPT = (
    "这是一页手写的英语生词本/错题本照片。请识别图中所有手写的英文单词，按从上到下、从左到右的顺序输出。\n"
    "规则：\n"
    "1. 只提取英文单词；忽略标题、页眉、单元名、日期、编号和中文说明；被划掉的词不要。\n"
    "2. 每个单词后面如果写了中文释义，填入 meaning；没有中文释义就填空字符串。\n"
    "3. 只输出一个 JSON 数组，不要任何解释，不要 markdown 代码块。\n"
    '格式示例：[{"word":"abandon","meaning":"放弃"},{"word":"curious","meaning":""}]'
)

_status_cache: dict = {"at": 0.0, "value": None}


class OCRUnavailableError(RuntimeError):
    """视觉模型服务不可用（没启动 / 超时 / 返回异常）。"""


def _request_json(method: str, path: str, payload: dict | None = None, timeout: float = 10.0) -> dict:
    url = f"{OCR_BASE_URL}{path}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={"Content-Type": "application/json", "Authorization": "Bearer local"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def get_ocr_status(force: bool = False) -> dict:
    """探测视觉模型是否在线，结果缓存 5 秒。"""
    now = time.time()
    if not force and _status_cache["value"] and now - _status_cache["at"] < 5:
        return _status_cache["value"]

    result = {
        "online": False,
        "enabled": OCR_ENABLED,
        "engine": "MLX (mlx_vlm.server)",
        "base_url": OCR_BASE_URL,
        "model": OCR_MODEL,
        "models": [],
    }
    if OCR_ENABLED:
        try:
            data = _request_json("GET", "/models", timeout=1.2)
            items = data.get("data", []) or []
            ids = [item.get("id", "") for item in items]
            result["models"] = ids
            result["online"] = bool(ids) or bool(items)
            # 选模型优先级：已加载且就是配置的模型 > 配置的模型 > 名字带 VL 的模型 > 第一个
            preferred = next((item.get("id") for item in items if item.get("loaded") and item.get("id") == OCR_MODEL), None)
            if not preferred:
                preferred = next((item.get("id") for item in items if item.get("id") == OCR_MODEL), None)
            if not preferred:
                preferred = next((item.get("id") for item in items if item.get("loaded") and "VL" in (item.get("id") or "").upper()), None)
            if not preferred:
                preferred = next((item.get("id") for item in items if "VL" in (item.get("id") or "").upper()), None)
            result["model"] = preferred or (ids[0] if ids else OCR_MODEL)
        except Exception:
            result["online"] = False

    _status_cache.update({"at": now, "value": result})
    return result


def _guess_mime(data: bytes) -> str | None:
    for sig, mime in _IMAGE_SIGNATURES:
        if data.startswith(sig):
            if mime == "image/webp" and data[8:12] != b"WEBP":
                continue
            return mime
    return None


def _prepare_image(data: bytes) -> tuple[bytes, str]:
    """校验图片并转成适合模型的大小（转正 EXIF 方向、长边缩到 1600 内、统一 JPEG）。"""
    if not data:
        raise ValueError("图片内容为空")
    if len(data) > MAX_IMAGE_BYTES:
        raise ValueError(f"图片太大了（{len(data) // 1024 // 1024}MB），请压缩到 {MAX_IMAGE_BYTES // 1024 // 1024}MB 以内")
    mime = _guess_mime(data)
    if not mime:
        raise ValueError("暂不支持这种图片格式，请上传 JPG / PNG / WebP 照片（iPhone HEIC 可先截图或改照片格式）")

    try:
        from PIL import Image, ImageOps
    except Exception:
        return data, mime

    try:
        img = Image.open(io.BytesIO(data))
        img = ImageOps.exif_transpose(img)
        if img.mode not in ("RGB", "L"):
            # 透明背景贴到白纸上，避免转 JPEG 后发黑
            background = Image.new("RGB", img.size, (255, 255, 255))
            if img.mode == "RGBA":
                background.paste(img, mask=img.split()[-1])
                img = background
            else:
                img = img.convert("RGB")
        if img.mode == "L":
            img = img.convert("RGB")
        longest = max(img.size)
        if longest > MAX_IMAGE_SIDE:
            scale = MAX_IMAGE_SIDE / float(longest)
            img = img.resize((max(1, int(img.width * scale)), max(1, int(img.height * scale))), Image.LANCZOS)
        out = io.BytesIO()
        img.save(out, format="JPEG", quality=85, optimize=True)
        return out.getvalue(), "image/jpeg"
    except Exception as exc:
        raise ValueError(f"图片无法解析：{exc}")


def _extract_json_array(text: str) -> list:
    """从模型输出里稳健地掏出 JSON 数组（容忍 ```json 代码块、前后废话、单引号等）。"""
    if not text:
        return []
    cleaned = text.strip()
    cleaned = re.sub(r"^```[a-zA-Z]*\s*", "", cleaned)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    start = cleaned.find("[")
    end = cleaned.rfind("]")
    if start >= 0 and end > start:
        snippet = cleaned[start:end + 1]
        for attempt in (snippet, snippet.replace("'", '"')):
            try:
                data = json.loads(attempt)
                if isinstance(data, list):
                    return data
            except Exception:
                continue
    # 兜底：可能返回了 {"words":[...]} 对象，或干脆只列了词
    try:
        obj = json.loads(cleaned)
        if isinstance(obj, dict):
            for key in ("words", "items", "data"):
                if isinstance(obj.get(key), list):
                    return obj[key]
    except Exception:
        pass
    # 最后兜底：逐行抽 {"word": "...", "meaning": "..."} 片段
    pairs = re.findall(r'"word"\s*:\s*"([^"]+)"(?:\s*,\s*"meaning"\s*:\s*"([^"]*)")?', cleaned)
    if pairs:
        return [{"word": w, "meaning": m or ""} for w, m in pairs]
    return []


def _clean_word(raw: str) -> str:
    word = (raw or "").strip().strip(".,;:!?\"'()[]{}")
    word = re.sub(r"^\d+[\.\)、]\s*", "", word)  # 去掉可能带上的序号 "1. "
    word = re.sub(r"[^A-Za-z\-' ]", "", word).strip()
    word = re.sub(r"\s+", " ", word)
    return word


def _clean_meaning(raw: str) -> str:
    meaning = (raw or "").strip()
    meaning = re.sub(r"^[\s:：\-—]+", "", meaning)
    return meaning[:120]


def _correct_against_dictionary(db: Session, items: list[dict]) -> list[dict]:
    """把模型识别出的词与本地词库对齐：完全命中直接用词库；形近词自动纠正；不在词库的保留为“词库外”。"""
    words = db.query(Word).all()
    by_lower = {w.word.lower(): w for w in words}
    keys = sorted(by_lower.keys())

    results: list[dict] = []
    seen: set[str] = set()
    for item in items:
        if not isinstance(item, dict):
            continue
        original = _clean_word(str(item.get("word") or ""))
        meaning_raw = _clean_meaning(str(item.get("meaning") or ""))
        if not original or len(original) < 2 or len(original) > 40:
            continue
        # 纯数字、纯符号已经在 _clean_word 里滤掉了
        lower = original.lower()
        corrected_from = None
        matched: Word | None = by_lower.get(lower)

        if matched is None and " " not in lower:
            cutoff = 0.9 if len(lower) <= 4 else (0.86 if len(lower) <= 7 else 0.82)
            candidates = difflib.get_close_matches(lower, keys, n=1, cutoff=cutoff)
            if candidates:
                cand = candidates[0]
                # 长度差太多不纠正（避免把长词纠成一个短词）
                if abs(len(cand) - len(lower)) <= 2:
                    matched = by_lower[cand]
                    corrected_from = original

        if matched:
            final_word = matched.word.lower()
            entry = {
                "word": matched.word,
                "meaning": matched.meaning,
                "recognized_meaning": meaning_raw or None,
                "phonetic": matched.phonetic,
                "level": matched.level,
                "level_name": _level_name(matched.level),
                "in_dictionary": True,
                "corrected_from": corrected_from,
                "need_meaning": False,
            }
        else:
            final_word = lower
            entry = {
                "word": lower,
                "meaning": meaning_raw or None,
                "recognized_meaning": meaning_raw or None,
                "phonetic": None,
                "level": None,
                "level_name": "词库外",
                "in_dictionary": False,
                "corrected_from": None,
                "need_meaning": not bool(meaning_raw),
            }
        if final_word in seen:
            continue
        seen.add(final_word)
        results.append(entry)
        if len(results) >= MAX_WORDS:
            break
    return results


def _level_name(level: int | None) -> str:
    names = {1: "CET-4 基础", 2: "CET-4 核心", 3: "CET-6", 4: "TOEFL", 5: "IELTS/GRE"}
    return names.get(level, f"Lv.{level}" if level else "词库外")


def recognize_handwriting(db: Session, image_bytes: bytes) -> dict:
    """识别一张手写本照片，返回候选单词列表（未写库，交由前端确认后导入）。"""
    if not OCR_ENABLED:
        raise OCRUnavailableError("手写识别功能已关闭（OCR_LLM_ENABLED=0）")
    image_bytes, mime = _prepare_image(image_bytes)

    status = get_ocr_status()
    if not status["online"]:
        raise OCRUnavailableError(
            f"手写识别模型未启动（{OCR_BASE_URL} 连不上），请先运行 ~/mlx-qwen-vlm/start-qwen-vl.sh"
        )

    data_url = f"data:{mime};base64,{base64.b64encode(image_bytes).decode('ascii')}"
    payload = {
        "model": status.get("model") or OCR_MODEL,
        "messages": [
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": PROMPT},
                    {"type": "image_url", "image_url": {"url": data_url}},
                ],
            }
        ],
        "max_tokens": 1024,
        "temperature": 0.0,
        "reasoning_effort": "none",
    }

    started = time.perf_counter()
    try:
        response = _request_json("POST", "/chat/completions", payload, timeout=OCR_TIMEOUT)
    except urllib.error.HTTPError as exc:
        detail = ""
        try:
            detail = exc.read().decode("utf-8", "ignore")[:200]
        except Exception:
            pass
        raise OCRUnavailableError(f"手写识别模型返回错误（HTTP {exc.code}）：{detail}")
    except Exception as exc:
        raise OCRUnavailableError(f"手写识别模型调用失败：{exc}")
    elapsed_ms = int((time.perf_counter() - started) * 1000)

    choices = response.get("choices") or []
    content = ""
    if choices:
        message = choices[0].get("message") or {}
        content = message.get("content") or ""
    raw_items = _extract_json_array(content)
    words = _correct_against_dictionary(db, raw_items)
    usage = response.get("usage") or {}

    return {
        "words": words,
        "count": len(words),
        "model": status.get("model") or OCR_MODEL,
        "elapsed_ms": elapsed_ms,
        "prompt_tokens": usage.get("prompt_tokens"),
        "completion_tokens": usage.get("completion_tokens"),
        "raw_text": content[:2000],
    }