"""word-pk 官方词库「持续扩充」生成器核心库。

整体思路（为什么要这么绕，而不是直接让模型瞎编单词）：
1. 候选词来自本机 wordfreq 英语词频库 + NLTK WordNet 词表：保证是真词、排除停用词/脏词/
   专有名词/复数与变形词，再按词频高低挑选，避免模型编造 “abandonation” 这种假词。
2. 词条内容（中文释义、音标、例句）交给本地 Qwen3.5-4B 生成并严格校验；模型挂了或个别词
   生成不合格时，回退到 WordNet 自带中文释义；再不合格就跳过，绝不把垃圾写进 words 表。
3. 每批只生成少量单词、批间 sleep，避免长时间占住 8082 端口把拍照识别请求堵死。

本模块只提供函数；常驻循环在 wordgen_daemon.py，启停控制在 wordgen.sh。
"""
from __future__ import annotations

import difflib  # noqa: F401  (保留给后续容错扩展)
import json
import os
import re
import sqlite3
import sys
import time
import urllib.error
import urllib.request
import warnings
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

DEFAULT_DB = BACKEND_DIR / "word_pk.db"

# 与现有 5000 词库保持完全一致：等级 → 分类
CATEGORY_BY_LEVEL = {
    1: "CET4",
    2: "CET4",
    3: "CET6",
    4: "TOEFL",
    5: "IELTS/GRE",
}
LEVELS = (1, 2, 3, 4, 5)

# 模型服务配置（默认用 8082 上已经常驻的 Qwen3.5-4B，自带文本+视觉能力）
LLM_BASE_URL = os.getenv("WORDGEN_LLM_BASE_URL", "http://127.0.0.1:8082/v1").rstrip("/")
LLM_MODEL = os.getenv("WORDGEN_LLM_MODEL", "mlx-community/Qwen3.5-4B-MLX-4bit")
LLM_TIMEOUT = float(os.getenv("WORDGEN_LLM_TIMEOUT", "180"))
BATCH_SIZE = max(1, int(os.getenv("WORDGEN_BATCH_SIZE", "6")))
MIN_ZIPF = float(os.getenv("WORDGEN_MIN_ZIPF", "2.0"))
SCAN_LIMIT = int(os.getenv("WORDGEN_SCAN_LIMIT", "200000"))

# 词表之外再挡一层：高频虚词/代词/常见动词变形等，不适合当“生词”考
EXTRA_STOPWORDS = {
    "really", "something", "anything", "nothing", "everything", "someone", "anyone",
    "everyone", "nobody", "however", "whatever", "whenever", "wherever", "therefore",
    "moreover", "otherwise", "already", "almost", "always", "never", "often", "sometimes",
    "usually", "perhaps", "maybe", "indeed", "rather", "quite", "pretty", "enough",
    "during", "without", "within", "through", "throughout", "toward", "towards",
    "against", "among", "between", "behind", "beside", "beyond", "beneath", "underneath",
    "around", "across", "along", "away", "might", "could", "would", "should", "shall",
    "must", "need", "dare", "ought", "being", "having", "doing", "going", "yeah", "okay",
    "anymore", "according", "including", "regarding", "concerning",
}

BLOCKED_MEANING_FRAGMENTS = ("海洛因", "毒品", "色情", "性交", "裸体", "妓女", "阴茎", "阴道")

# pyc 缓存、WordNet 词形集合只算一次；daemon 启动时构建候选池会用到
_WORDNET_GOOD_LEMMAS: set[str] | None = None
_PERSON_NAMES: set[str] | None = None


class LLMUnavailableError(RuntimeError):
    """本地模型服务没开 / 超时 / 返回非 JSON（可重试，不丢当前批次）。"""


def level_for_zipf(zipf: float) -> int:
    """按词频给新词定难度等级（和现有 5000 词库各等级词频分布对齐）。

    zipf 是 wordfreq 的“词频指数”，范围 0~8，越大越常见：
      >=5.0 最常用 → Lv1（CET4 基础）
      4.5~5.0     → Lv2（CET4 核心）
      4.0~4.5     → Lv3（CET6）
      3.5~4.0     → Lv4（TOEFL）
      <3.5        → Lv5（IELTS/GRE）
    越往后新增的词会自然偏向高等级（更少见、更难），不会把生僻词塞进 Lv1。
    """
    if zipf >= 5.0:
        return 1
    if zipf >= 4.5:
        return 2
    if zipf >= 4.0:
        return 3
    if zipf >= 3.5:
        return 4
    return 5


def contains_cjk(text: str) -> bool:
    return any("\u4e00" <= ch <= "\u9fff" for ch in text or "")


def _now_iso() -> str:
    return time.strftime("%Y-%m-%d %H:%M:%S")


def _load_wordnet_good_lemmas() -> set[str]:
    """WordNet 里“小写、非专有名词、非地名/人名”的单词集合。"""
    global _WORDNET_GOOD_LEMMAS
    if _WORDNET_GOOD_LEMMAS is not None:
        return _WORDNET_GOOD_LEMMAS

    warnings.filterwarnings("ignore")
    from nltk.corpus import wordnet as wn
    from src.seed_wordnet_official_words import PROPER_NOUN_DEFINITION_PREFIXES

    good: set[str] = set()
    for synset in wn.all_synsets():
        definition = synset.definition().lower()
        if synset.instance_hypernyms() or definition.startswith(PROPER_NOUN_DEFINITION_PREFIXES):
            continue
        for lemma in synset.lemma_names("eng"):
            # 专有名词在 WordNet 里首字母大写，这里按大小写严格匹配，天然把 York/Michael 挡掉
            if lemma.isalpha() and lemma.islower():
                good.add(lemma)
    _WORDNET_GOOD_LEMMAS = good
    return good


def _load_person_names() -> set[str]:
    """常见英文人名（John/David/Mary…），避免把它们当生词收进词库。"""
    global _PERSON_NAMES
    if _PERSON_NAMES is not None:
        return _PERSON_NAMES
    try:
        from nltk.corpus import names

        _PERSON_NAMES = {
            w.lower() for w in names.words("male.txt") + names.words("female.txt")
        }
    except Exception:
        _PERSON_NAMES = set()
    return _PERSON_NAMES


def _existing_words(db_path: Path | str) -> set[str]:
    con = sqlite3.connect(str(db_path), timeout=30)
    try:
        return {w.lower() for (w,) in con.execute("SELECT word FROM words")}
    finally:
        con.close()


def _is_inflected(word: str) -> bool:
    """挡掉过去式/进行时/复数等变形（said → say，getting → get），只收原形词。"""
    warnings.filterwarnings("ignore")
    from nltk.corpus import wordnet as wn

    for pos in (wn.NOUN, wn.VERB, wn.ADJ, wn.ADV):
        lemma = wn.morphy(word, pos)
        if lemma and lemma != word:
            return True
    return False


def build_candidates(db_path: Path | str = DEFAULT_DB, scan_limit: int = SCAN_LIMIT) -> list[dict]:
    """按词频从高到低产出还没收录过的候选词（只返回真词）。"""
    warnings.filterwarnings("ignore")
    from wordfreq import top_n_list, zipf_frequency
    from src.seed_wordnet_official_words import STOPWORDS, BLOCKED_WORDS

    good_lemmas = _load_wordnet_good_lemmas()
    person_names = _load_person_names()
    existing = _existing_words(db_path)
    seen: set[str] = set(existing)
    candidates: list[dict] = []

    for raw_word in top_n_list("en", scan_limit):
        word = raw_word.lower()
        if word in seen or word in STOPWORDS or word in BLOCKED_WORDS or word in EXTRA_STOPWORDS or word in person_names:
            continue
        if not re.fullmatch(r"[a-z]{4,15}", word):
            continue
        if word not in good_lemmas:
            continue
        # 挡掉复数（years/things/hours）和变形词（said/getting/used）
        if word.endswith("s") and not word.endswith("ss") and word[:-1] in good_lemmas:
            continue
        if _is_inflected(word):
            continue
        zipf = zipf_frequency(word, "en")
        if zipf < MIN_ZIPF:
            continue
        seen.add(word)
        candidates.append({"word": word, "zipf": zipf})

    return candidates


# ---------------------------- 模型调用与清洗校验 ----------------------------

def _build_prompt(words: list[str]) -> str:
    word_list = ", ".join(words)
    return (
        "你是一名严谨的英语词汇编辑。请为下面每个英语单词编写一条适合英语学习者的词条。\n"
        "只输出一个 JSON 数组，不要 markdown 代码块，不要任何解释；数组顺序与给定单词顺序一致。\n"
        "每个元素的格式：\n"
        '{"word":"给定单词","meaning":"简明中文释义，多个义项用；分隔，最多3个","phonetic":"/国际音标/","example":"1句自然的英文例句（6-14词），必须包含该单词"}\n'
        "要求：释义准确简洁；音标用国际音标并放在斜杠中；每个单词只写 1 句例句。\n"
        f"单词：{word_list}"
    )


def _extract_json_array(text: str) -> list:
    """从模型输出里尽量稳地抠出 JSON 数组（容忍 markdown 代码块 / 前后废话）。"""
    text = (text or "").strip()
    if not text:
        raise ValueError("模型返回为空")
    text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
    text = re.sub(r"\s*```$", "", text)

    start, end = text.find("["), text.rfind("]")
    if start != -1 and end > start:
        chunk = text[start:end + 1]
        for candidate in (chunk, re.sub(r",\s*([}\]])", r"\1", chunk)):
            try:
                data = json.loads(candidate)
                if isinstance(data, list):
                    return data
            except Exception:
                pass

    # 最后兜底：逐个对象抠
    items = []
    for match in re.finditer(r"\{[^{}]*\}", text):
        try:
            obj = json.loads(match.group(0))
            if isinstance(obj, dict):
                items.append(obj)
        except Exception:
            continue
    if items:
        return items
    raise ValueError(f"无法解析模型返回的 JSON：{text[:160]}")


def call_llm_for_words(words: list[str]) -> list:
    """请求本地模型生成词条；服务不可用抛 LLMUnavailableError，解析失败抛 ValueError。"""
    payload = {
        "model": LLM_MODEL,
        "temperature": 0,
        "max_tokens": 220 + 120 * len(words),
        "messages": [{"role": "user", "content": _build_prompt(words)}],
    }
    req = urllib.request.Request(
        f"{LLM_BASE_URL}/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "Authorization": "Bearer local"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=LLM_TIMEOUT) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise LLMUnavailableError(f"模型服务不可用（{LLM_BASE_URL}）：{exc}") from exc
    except json.JSONDecodeError as exc:
        raise LLMUnavailableError(f"模型服务返回非 JSON：{exc}") from exc

    try:
        content = data["choices"][0]["message"].get("content") or ""
    except Exception as exc:
        raise LLMUnavailableError(f"模型返回结构异常：{exc}") from exc
    return _extract_json_array(content)


def _clean_meaning(raw) -> str | None:
    if not isinstance(raw, str):
        return None
    raw = raw.strip().replace("\n", "；").replace(";", "；").replace("……", "…")
    parts = [p.strip(" ，,。.、") for p in re.split("；", raw) if p.strip(" ，,。.、")]
    deduped: list[str] = []
    for part in parts:
        if part not in deduped:
            deduped.append(part)
    meaning = "；".join(deduped[:4])
    if not meaning or not contains_cjk(meaning):
        return None
    if len(meaning) > 60:
        return None
    if any(fragment in meaning for fragment in BLOCKED_MEANING_FRAGMENTS):
        return None
    # 纯英文/拼音伪释义不要
    if len(re.findall(r"[\u4e00-\u9fff]", meaning)) < 1:
        return None
    return meaning


def _clean_phonetic(raw) -> str | None:
    if not isinstance(raw, str):
        return None
    text = raw.strip()
    if not text:
        return None
    core = re.sub(r"^[/\[]+|[/\]]+$", "", text).strip()
    if not core or len(core) > 48:
        return None
    # 音标里常见 IPA 字符 + 英文字母 + 重音符号、连字符
    if not re.fullmatch(r"[A-Za-z\u0250-\u02ff\u02b0-\u02ffˈˌː.əɜɪʊʌæɑɒɔɛʃʒθðŋɜːr\s'-]+", core):
        return None
    return f"/{core}/"


def _clean_example(raw, word: str) -> str | None:
    if not isinstance(raw, str):
        return None
    text = re.sub(r"\s+", " ", raw.strip().strip("\"'“”"))
    if not text:
        return None
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", text) if s.strip()]
    pattern = re.compile(rf"\b{re.escape(word)}\w{{0,4}}\b", re.IGNORECASE)
    for sentence in sentences:
        if pattern.search(sentence) and 8 <= len(sentence) <= 180 and sentence[-1:] in ".!?":
            return sentence
    for sentence in sentences:
        if pattern.search(sentence) and 8 <= len(sentence) <= 180:
            return sentence + "."
    return None


def _wordnet_fallback(word: str) -> dict | None:
    """LLM 漏词/失败时的兜底：用 WordNet 自带中文释义。"""
    try:
        from src.seed_wordnet_official_words import (
            BLOCKED_MEANING_FRAGMENTS as SEED_BLOCKED,
            word_meaning_and_example,
        )

        data = word_meaning_and_example(word)
    except Exception:
        return None
    if not data:
        return None
    meaning_raw, example_raw = data
    meaning = _clean_meaning(meaning_raw)
    if not meaning:
        return None
    if any(fragment in meaning_raw for fragment in SEED_BLOCKED):
        return None
    example = _clean_example(example_raw, word) or ""
    if example.lower().startswith("learn how to use"):
        example = ""
    return {"word": word, "meaning": meaning, "phonetic": None, "example": example}


def _validate_entry(entry: dict, word: str) -> dict | None:
    if not isinstance(entry, dict):
        return None
    returned_word = str(entry.get("word", "")).strip().lower()
    if returned_word != word:
        return None
    meaning = _clean_meaning(entry.get("meaning"))
    if not meaning:
        return None
    phonetic = _clean_phonetic(entry.get("phonetic"))
    example = _clean_example(entry.get("example"), word) or ""
    return {"word": word, "meaning": meaning, "phonetic": phonetic, "example": example}


def generate_batch(words: list[str], log=print) -> dict[str, dict]:
    """为一批单词生成词条。

    模型服务彻底不可用时抛 LLMUnavailableError（上层等一会重试同一批，不丢词）；
    模型在线但某些词生成不合格/漏词时，用 WordNet 兜底，兜不住就跳过该词。
    """
    if not words:
        return {}

    raw_items: list | None = None
    last_parse_error: Exception | None = None
    for attempt in range(1, 3):
        try:
            raw_items = call_llm_for_words(words)
            if isinstance(raw_items, list) and raw_items:
                break
            last_parse_error = ValueError("模型返回空的 JSON 数组")
        except ValueError as exc:  # 只有解析失败才在这里重试；不可用会直接抛出
            last_parse_error = exc
            log(f"[warn] 第 {attempt} 次解析失败：{exc}")
            time.sleep(1)
    if not raw_items:
        log(f"[warn] 模型连续解析失败，本批全部回退 WordNet：{last_parse_error}")
        raw_items = []

    by_word: dict[str, dict] = {}
    for item in raw_items:
        if not isinstance(item, dict):
            continue
        word = str(item.get("word", "")).strip().lower()
        if word and word not in by_word:
            by_word[word] = item

    results: dict[str, dict] = {}
    for word in words:
        data = _validate_entry(by_word.get(word), word)
        if data is None:
            data = _wordnet_fallback(word)
            if data:
                results[word] = data
                log(f"[fallback] {word} 用 WordNet 释义兜底")
            else:
                log(f"[skip] {word} 模型与 WordNet 都没给出合格词条，跳过")
            continue
        results[word] = data
    return results


# ---------------------------- 数据库写入与统计 ----------------------------

def insert_words(db_path: Path | str, entries: list[dict]) -> int:
    """把词条写入 words 表；按小写查重，冲突跳过；返回真正插入条数。"""
    if not entries:
        return 0
    con = sqlite3.connect(str(db_path), timeout=30)
    inserted = 0
    try:
        con.execute("PRAGMA busy_timeout=30000")
        for item in entries:
            word = item["word"].lower()
            exists = con.execute("SELECT 1 FROM words WHERE lower(word)=?", (word,)).fetchone()
            if exists:
                continue
            cur = con.execute(
                "INSERT OR IGNORE INTO words(word, meaning, phonetic, level, category, example) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (
                    word,
                    item["meaning"],
                    item.get("phonetic") or None,
                    int(item["level"]),
                    item.get("category") or CATEGORY_BY_LEVEL[int(item["level"])],
                    item.get("example") or "",
                ),
            )
            inserted += cur.rowcount or 0
        con.commit()
    finally:
        con.close()
    return inserted


def db_stats(db_path: Path | str = DEFAULT_DB) -> dict:
    con = sqlite3.connect(str(db_path), timeout=30)
    try:
        official_by_level = {
            int(level): int(count)
            for level, count in con.execute(
                "SELECT level, COUNT(*) FROM words WHERE category IS NULL OR category != 'CUSTOM' "
                "GROUP BY level"
            )
        }
        total_official = sum(official_by_level.values())
        total_all = con.execute("SELECT COUNT(*) FROM words").fetchone()[0]
        return {
            "official_total": int(total_official),
            "official_by_level": {str(k): v for k, v in sorted(official_by_level.items())},
            "all_total": int(total_all),
        }
    finally:
        con.close()