"""Is a typed answer the right one?

Comparing letter by letter fails people who know the answer: "gliadin, glutenin"
for "Glutenin and gliadin". So capitals, punctuation and opening words don't
count, and a list can come in any order. A typo does count, because one letter
can change the meaning, as in "intermolecular" and "intramolecular". For what
this can't know, the results page lets you count your answer as right.
"""

import re
import unicodedata

_OPENING = re.compile(r"^(?:(?:the|an?|it s|it is|they are|about|around|approximately) )+")


def _key(text: str) -> str:
    """What is left of an answer once the things that don't matter are gone."""
    text = unicodedata.normalize("NFKC", text).casefold()
    text = re.sub(r"(?<=\d),(?=\d)", "", text)  # 1,00,000 and 1,000,000
    text = re.sub(r"(?<!\S)[-\u2212](?=\d)", "minus ", text)
    text = re.sub(r"(?<=\d)\s*(?:%|percent\b|per cent\b)", "", text)
    # Letters, numbers and marks. Without the marks, Hindi loses its vowels.
    words = "".join(c if unicodedata.category(c)[0] in "LMN" else " " for c in text).split()
    whole = " ".join(words)
    return _OPENING.sub("", whole) or whole


def _items(text: str) -> list[str]:
    parts = re.split(r"[,;&\n]|\band\b", re.sub(r"(?<=\d),(?=\d)", "", text), flags=re.IGNORECASE)
    return sorted(key for key in map(_key, parts) if key)


def same_answer(given: str, right: str) -> bool:
    if not given.strip():
        return False
    if given.strip().casefold() == right.strip().casefold():
        return True
    if _key(given) == _key(right) != "":
        return True
    return len(_items(right)) > 1 and _items(given) == _items(right)
