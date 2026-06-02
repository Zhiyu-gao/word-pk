import warnings

import nltk
from sqlalchemy import func, or_
from wordfreq import top_n_list, zipf_frequency

from .database import SessionLocal
from .models.word import Word


TARGET_PER_LEVEL = 1000
SCAN_WORD_COUNT = 100000

CATEGORY_BY_LEVEL = {
    1: "CET4",
    2: "CET4",
    3: "CET6",
    4: "TOEFL",
    5: "IELTS/GRE",
}

STOPWORDS = {
    "able", "about", "above", "after", "again", "against", "also", "although",
    "always", "among", "another", "around", "because", "before", "being",
    "below", "between", "both", "cannot", "could", "does", "done", "down",
    "each", "either", "else", "ever", "every", "from", "have", "having",
    "here", "hers", "himself", "into", "itself", "just", "less", "many",
    "more", "most", "much", "must", "myself", "never", "none", "only",
    "other", "ours", "over", "same", "shall", "should", "some", "such",
    "than", "that", "their", "them", "then", "there", "these", "they",
    "this", "those", "though", "through", "under", "until", "upon", "were",
    "what", "when", "where", "which", "while", "with", "within", "would",
    "your", "yourself", "will", "very", "even", "going",
}

BLOCKED_WORDS = {
    "bitch", "bastard", "damn", "fuck", "fucking", "shit", "crap", "asshole",
    "slut", "whore", "nazi", "porn", "penis", "vagina", "sex", "sexy",
}

BLOCKED_MEANING_FRAGMENTS = {
    "海洛因",
}

PROPER_NOUN_DEFINITION_PREFIXES = (
    "a city ",
    "a town ",
    "a village ",
    "a state ",
    "a country ",
    "a republic ",
    "a monarchy ",
    "a native or inhabitant",
    "the capital ",
    "the area of ",
    "a member of ",
    "a river ",
    "an island ",
    "a string of ",
    "a mountain ",
)


def ensure_wordnet_data():
    nltk.download("wordnet", quiet=True)
    nltk.download("omw-1.4", quiet=True)


def clean_cmn_lemma(value: str) -> str:
    value = value.replace("_", "").replace("+", "")
    return value.strip()


def contains_cjk(value: str) -> bool:
    return any("\u4e00" <= char <= "\u9fff" for char in value)


def supported_cmn_lemmas(synset) -> list[str]:
    try:
        lemmas = synset.lemma_names("cmn")
    except Exception:
        return []

    cleaned: list[str] = []
    for lemma in lemmas:
        lemma = clean_cmn_lemma(lemma)
        if lemma and contains_cjk(lemma) and lemma not in cleaned:
            cleaned.append(lemma)
    return cleaned


def looks_like_proper_noun_definition(definition: str) -> bool:
    definition = definition.lower()
    return definition.startswith(PROPER_NOUN_DEFINITION_PREFIXES)


def normalize_candidate_word(raw_word: str) -> str:
    from nltk.corpus import wordnet as wn

    choices: list[str] = []
    for pos in [wn.NOUN, wn.VERB, wn.ADJ, wn.ADV]:
        lemma = wn.morphy(raw_word, pos)
        if lemma:
            choices.append(lemma)

    if raw_word.endswith("ies") and len(raw_word) > 4:
        choices.append(raw_word[:-3] + "y")
    if raw_word.endswith("es") and len(raw_word) > 4:
        choices.append(raw_word[:-2])
    if raw_word.endswith("s") and not raw_word.endswith("ss") and len(raw_word) > 4:
        choices.append(raw_word[:-1])

    choices.append(raw_word)
    valid = [item.lower() for item in choices if item and item.isalpha()]
    valid = list(dict.fromkeys(valid))
    return min(valid, key=len) if valid else raw_word


def pick_synset(word: str):
    from nltk.corpus import wordnet as wn

    synsets = wn.synsets(word)
    if not synsets:
        return None, []

    exact = [
        synset for synset in synsets
        if word in {lemma.lower().replace("_", "") for lemma in synset.lemma_names("eng")}
    ]

    for synset in [*exact, *synsets]:
        cmn_lemmas = supported_cmn_lemmas(synset)
        if cmn_lemmas and not looks_like_proper_noun_definition(synset.definition()):
            return synset, cmn_lemmas

    return None, []


def word_meaning_and_example(word: str):
    synset, meanings = pick_synset(word)
    if not synset:
        return None

    from nltk.corpus import wordnet as wn

    for candidate in [synset, *wn.synsets(word)[:8], *synset.similar_tos()[:2]]:
        if looks_like_proper_noun_definition(candidate.definition()):
            continue
        for lemma in supported_cmn_lemmas(candidate):
            if lemma not in meanings:
                meanings.append(lemma)

    meaning = "；".join(meanings[:5])
    if any(fragment in meaning for fragment in BLOCKED_MEANING_FRAGMENTS):
        return None

    examples = synset.examples()
    example = examples[0] if examples else f"Learn how to use {word} in a sentence."
    return meaning, example


def generated_candidates(existing_words: set[str]):
    from nltk.corpus import wordnet as wn

    warnings.filterwarnings("ignore")
    seen = set(existing_words)
    candidates = []

    for raw_word in top_n_list("en", SCAN_WORD_COUNT):
        raw_word = raw_word.lower()
        word = normalize_candidate_word(raw_word)

        if (
            word in seen
            or word in STOPWORDS
            or word in BLOCKED_WORDS
            or not word.isalpha()
            or len(word) < 4
            or len(word) > 15
        ):
            continue

        data = word_meaning_and_example(word)
        if not data:
            continue

        seen.add(word)
        meaning, example = data
        candidates.append({
            "word": word,
            "meaning": meaning,
            "example": example,
            "frequency": zipf_frequency(word, "en"),
            "length": len(word),
        })

    candidates.sort(key=lambda item: (-item["frequency"], item["length"], item["word"]))
    return candidates


def seed_wordnet_official_words(target_per_level: int = TARGET_PER_LEVEL):
    ensure_wordnet_data()

    db = SessionLocal()
    try:
        existing_words = {word for (word,) in db.query(Word.word).all()}
        candidates = generated_candidates(existing_words)

        counts = dict(
            db.query(Word.level, func.count(Word.id))
            .filter(or_(Word.category.is_(None), Word.category != "CUSTOM"))
            .group_by(Word.level)
            .all()
        )

        created_by_level: dict[int, int] = {}
        candidate_index = 0

        for level in range(1, 6):
            current_count = counts.get(level, 0)
            needed = max(0, target_per_level - current_count)
            created = 0

            while created < needed and candidate_index < len(candidates):
                item = candidates[candidate_index]
                candidate_index += 1

                if db.query(Word.id).filter(Word.word == item["word"]).first():
                    continue

                db.add(Word(
                    word=item["word"],
                    meaning=item["meaning"],
                    level=level,
                    category=CATEGORY_BY_LEVEL[level],
                    example=item["example"],
                ))
                created += 1

            created_by_level[level] = created

        db.commit()

        final_counts = [
            (level, count)
            for level, count in db.query(Word.level, func.count(Word.id))
            .filter(or_(Word.category.is_(None), Word.category != "CUSTOM"))
            .group_by(Word.level)
            .order_by(Word.level)
            .all()
        ]

        print({
            "target_per_level": target_per_level,
            "created_by_level": created_by_level,
            "final_counts": final_counts,
            "unused_candidates": len(candidates) - candidate_index,
        })
    finally:
        db.close()


if __name__ == "__main__":
    seed_wordnet_official_words()
