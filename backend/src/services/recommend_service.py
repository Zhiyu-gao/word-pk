"""错题本个性化词库推荐算法（纯函数模块，方便离线评估与论文复现）。

整体是一个「多因子打分 + MMR 多样性重排」的推荐器：
1. 词形相似度 sim(w, anchor)：编辑相似度 + 字符 2-gram Jaccard + 公共前后缀 + 同词根，
   用来找跟错题长得像、同词根的强化词（形近词最容易混）。
2. 难度拟合 difficulty_fit(w)：用 wordfreq 的 zipf 词频指数（0~8，越大越常见）度量单词难度，
   用高斯核把候选词拉向“错题的平均词频”，让推荐词难度跟错题对齐，而不是只看粗粒度等级。
3. 最终得分 base = α·sim + β·difficulty_fit；再按 MMR（Maximal Marginal Relevance）
   贪心选词：score = base - γ·max_sim(已选词)，避免一口气选出 10 个 abandon/abandoned/abandonment。
"""
from __future__ import annotations

import math
import random
import re
from difflib import SequenceMatcher

try:  # wordfreq 在 backend 虚拟环境里已安装；缺失时降级为常量
    from wordfreq import zipf_frequency as _zipf_frequency
except Exception:  # pragma: no cover
    _zipf_frequency = None

# 默认超参数（论文里写进表格的就是这几个数）
DEFAULT_PARAMS = {
    "alpha": 0.55,       # 词形相似度权重
    "beta": 0.35,        # 难度拟合权重
    "gamma": 0.30,       # MMR 多样性惩罚权重
    "sigma": 0.55,       # 高斯核带宽（zipf 单位）
    "shortlist_factor": 8,
    "shortlist_min": 40,
}

_ZIPF_CACHE: dict[str, float] = {}
_STEM_CACHE: dict[str, str] = {}

_SUFFIXES = (
    "ization", "ational", "fulness", "ousness", "iveness", "tion", "sion", "ment",
    "ness", "able", "ible", "ally", "ical", "ing", "ion", "ity", "ive", "ous",
    "ful", "less", "est", "er", "ed", "ly", "es", "s",
)


def zipf_of(word: str) -> float:
    """单词的 zipf 词频指数（越大越常见，常用词 5~6，生僻词 2~3）。"""
    w = (word or "").lower()
    if w in _ZIPF_CACHE:
        return _ZIPF_CACHE[w]
    if _zipf_frequency is None:
        value = 3.0
    else:
        try:
            value = float(_zipf_frequency(w, "en"))
        except Exception:
            value = 3.0
    _ZIPF_CACHE[w] = value
    return value


def _stem(word: str) -> str:
    w = word.lower()
    if w in _STEM_CACHE:
        return _STEM_CACHE[w]
    stem = w
    for suffix in _SUFFIXES:
        if len(w) - len(suffix) >= 4 and w.endswith(suffix):
            stem = w[: -len(suffix)]
            break
    _STEM_CACHE[w] = stem
    return stem


def _common_prefix(a: str, b: str) -> int:
    n = 0
    for x, y in zip(a, b):
        if x != y:
            break
        n += 1
    return n


def _common_suffix(a: str, b: str) -> int:
    n = 0
    for x, y in zip(reversed(a), reversed(b)):
        if x != y:
            break
        n += 1
    return n


def _bigrams(word: str) -> set[str]:
    padded = f"^{word.lower()}$"
    return {padded[i:i + 2] for i in range(len(padded) - 1)}


def edit_similarity(a: str, b: str) -> float:
    """字符级编辑相似度（SequenceMatcher.ratio，0~1）。"""
    a, b = a.lower(), b.lower()
    if a == b:
        return 1.0
    if not a or not b:
        return 0.0
    return SequenceMatcher(None, a, b).ratio()


def bigram_jaccard(a: str, b: str) -> float:
    """带首尾边界的字符 2-gram Jaccard 相似度（0~1），对词形变化敏感。"""
    ga, gb = _bigrams(a), _bigrams(b)
    if not ga or not gb:
        return 0.0
    inter = len(ga & gb)
    union = len(ga | gb)
    return inter / union if union else 0.0


def affix_similarity(a: str, b: str) -> float:
    """公共前缀/后缀得分（0~1）：前缀权重 0.6、后缀权重 0.4。"""
    a, b = a.lower(), b.lower()
    prefix = _common_prefix(a, b)
    suffix = _common_suffix(a, b)
    p_score = min(prefix, 5) / 5.0 if prefix >= 2 else 0.0
    s_score = min(suffix, 4) / 4.0 if suffix >= 3 else 0.0
    return 0.6 * p_score + 0.4 * s_score


def same_root(a: str, b: str) -> bool:
    """是否同词根：共同前缀≥4，或去常见词尾后词干相同（长度≥4）。"""
    a, b = a.lower(), b.lower()
    if len(a) < 4 or len(b) < 4:
        return False
    if _common_prefix(a, b) >= 4:
        return True
    sa, sb = _stem(a), _stem(b)
    return sa == sb and len(sa) >= 4 and (sa != a or sb != b)


def word_similarity(a: str, b: str) -> float:
    """综合词形相似度（0~1）：编辑相似度 0.45 + 2-gram 0.30 + 前后缀 0.15 + 同根 0.10。"""
    if a.lower() == b.lower():
        return 1.0
    score = (
        0.45 * edit_similarity(a, b)
        + 0.30 * bigram_jaccard(a, b)
        + 0.15 * affix_similarity(a, b)
        + 0.10 * (1.0 if same_root(a, b) else 0.0)
    )
    return max(0.0, min(1.0, score))


def difficulty_fit(zipf: float, target_zipf: float, sigma: float = DEFAULT_PARAMS["sigma"]) -> float:
    """高斯核难度拟合度（0~1）：zipf 越接近目标（错题平均词频）越接近 1。"""
    if sigma <= 0:
        return 1.0 if abs(zipf - target_zipf) < 0.1 else 0.0
    diff = zipf - target_zipf
    return math.exp(-(diff * diff) / (2.0 * sigma * sigma))


def level_quotas(level_weights: dict[int, int], total_slots: int) -> dict[int, int]:
    """按错题等级分布用最大余数法分配各等级名额。"""
    if total_slots <= 0:
        return {}
    weights = {int(k): max(0, int(v)) for k, v in level_weights.items() if int(v) > 0}
    if not weights:
        return {}
    total_weight = sum(weights.values())
    raw = {lv: total_slots * w / total_weight for lv, w in weights.items()}
    quotas = {lv: int(math.floor(v)) for lv, v in raw.items()}
    remainder = total_slots - sum(quotas.values())
    order = sorted(weights, key=lambda lv: (raw[lv] - quotas[lv], -lv), reverse=True)
    for lv in order[:remainder]:
        quotas[lv] += 1
    return {lv: q for lv, q in quotas.items() if q > 0}


def _anchor_weights(anchors: list[dict]) -> list[tuple[str, float]]:
    if not anchors:
        return []
    max_w = max(float(a.get("weight", 1.0)) for a in anchors) or 1.0
    out = []
    seen = set()
    for a in anchors:
        w = (a.get("word") or "").lower().strip()
        if not w or w in seen:
            continue
        seen.add(w)
        out.append((w, float(a.get("weight", 1.0)) / max_w))
    return out


def score_candidate(cand_word: str, anchor_items: list[tuple[str, float]],
                    target_zipf: float, params: dict | None = None) -> tuple[float, float, float]:
    """返回 (base_score, similarity, difficulty_fit)。"""
    p = {**DEFAULT_PARAMS, **(params or {})}
    if anchor_items:
        sim = max(weight * word_similarity(cand_word, a_word) for a_word, weight in anchor_items)
    else:
        sim = 0.0
    fit = difficulty_fit(zipf_of(cand_word), target_zipf, p["sigma"])
    base = p["alpha"] * sim + p["beta"] * fit
    return base, sim, fit


def select_personalized_words(
    candidates: list[dict],
    anchors: list[dict],
    quotas: dict[int, int],
    target_zipf: float,
    params: dict | None = None,
    rng: random.Random | None = None,
) -> list[dict]:
    """在给定候选词里为每个等级挑出 quota 个新鲜强化词（多因子 + MMR）。

    candidates: [{"id": 123, "word": "abandon", "level": 1}, ...]（调用方保证已排除错题词）
    anchors:    [{"word": "abandon", "weight": 2.5}, ...]
    quotas:     {1: 3, 2: 4, ...}
    target_zipf: 错题锚点的加权平均 zipf（目标难度）
    返回: [{"id","word","level","score","base_score","similarity","difficulty_fit","redundancy"}, ...]
    """
    p = {**DEFAULT_PARAMS, **(params or {})}
    anchor_items = _anchor_weights(anchors)
    rng = rng or random.Random(0)

    by_level: dict[int, list[dict]] = {}
    for cand in candidates:
        by_level.setdefault(int(cand.get("level") or 1), []).append(cand)

    selected: list[dict] = []
    selected_words: list[str] = []

    for level in sorted(quotas):
        quota = int(quotas[level])
        if quota <= 0:
            continue
        pool = by_level.get(level, [])
        if not pool:
            continue

        scored: list[dict] = []
        for cand in pool:
            word = cand["word"]
            base, sim, fit = score_candidate(word, anchor_items, target_zipf, p)
            # 极小随机扰动只用于打破完全同分，不影响可复现性（默认固定种子）
            scored.append({
                "id": cand["id"],
                "word": word,
                "level": level,
                "base_score": base,
                "similarity": sim,
                "difficulty_fit": fit,
                "tiebreak": rng.random() * 1e-6,
            })
        scored.sort(key=lambda x: (-x["base_score"], x["word"]))
        shortlist_size = max(quota * p["shortlist_factor"], p["shortlist_min"])
        shortlist = scored[:shortlist_size]

        picked_in_level = 0
        while picked_in_level < quota and shortlist:
            best = None
            for cand in shortlist:
                if selected_words:
                    redundancy = max(word_similarity(cand["word"], w) for w in selected_words)
                else:
                    redundancy = 0.0
                final_score = cand["base_score"] - p["gamma"] * redundancy + cand["tiebreak"]
                if best is None or final_score > best[0]:
                    best = (final_score, redundancy, cand)
            final_score, redundancy, cand = best
            shortlist.remove(cand)
            selected.append({
                "id": cand["id"],
                "word": cand["word"],
                "level": level,
                "score": round(final_score, 4),
                "base_score": round(cand["base_score"], 4),
                "similarity": round(cand["similarity"], 4),
                "difficulty_fit": round(cand["difficulty_fit"], 4),
                "redundancy": round(redundancy, 4),
            })
            selected_words.append(cand["word"])
            picked_in_level += 1

    return selected