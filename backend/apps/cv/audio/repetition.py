"""Repetition check across speech texts (contract section 5, "Wiederholungspruefung").

Every chapter text must stand on its own, and the radio plays them in any order,
so the same sentence opening or word sequence in two texts of one language is
audible. The check is a plain n-gram comparison:

- ``opening``: the first three words of a sentence (sentences with fewer than
  three words do not count) that another text also starts a sentence with.
- ``sequence``: four consecutive words within a sentence that another text also
  contains. A sequence that starts a sentence whose opening is already reported
  is not reported again.

Square-bracket audio tags such as ``[pause]`` or ``[thoughtful]`` are
instructions for ElevenLabs (``eleven_v3``), not spoken words: they are removed
before openings and sequences are computed, so two texts that share only a tag
do not warn.
"""

from __future__ import annotations

import re
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any, Final

OPENING_WORDS: Final = 3
SEQUENCE_WORDS: Final = 4
MAX_WARNINGS: Final = 20

_SENTENCE_SPLIT: Final = re.compile(r"(?<=[.!?])\s+")
_WORD: Final = re.compile(r"\w+")
#: An ElevenLabs audio tag, e.g. ``[short pause]`` (no nesting, no line break).
AUDIO_TAG: Final = re.compile(r"\[[^\[\]\n]*\]")


def strip_tags(text: str) -> str:
    """Remove audio tags from a speech text.

    Args:
        text: Speech text, possibly with tags like ``[pause]``.

    Returns:
        The text with every tag replaced by one space.
    """
    return AUDIO_TAG.sub(" ", text)


@dataclass(frozen=True)
class _Phrases:
    """Openings and sequences of one text; ``leading`` maps a sentence start to its opening."""

    openings: frozenset[str]
    sequences: frozenset[str]
    leading: dict[str, str]


def _phrases(text: str) -> _Phrases:
    openings: set[str] = set()
    sequences: set[str] = set()
    leading: dict[str, str] = {}
    for sentence in _SENTENCE_SPLIT.split(strip_tags(text).strip()):
        words = _WORD.findall(sentence.lower())
        if len(words) >= OPENING_WORDS:
            openings.add(" ".join(words[:OPENING_WORDS]))
        for start in range(len(words) - SEQUENCE_WORDS + 1):
            sequences.add(" ".join(words[start : start + SEQUENCE_WORDS]))
        if len(words) >= SEQUENCE_WORDS:
            leading[" ".join(words[:SEQUENCE_WORDS])] = " ".join(words[:OPENING_WORDS])
    return _Phrases(frozenset(openings), frozenset(sequences), leading)


def check(texts: Iterable[tuple[int, str]]) -> list[dict[str, Any]]:
    """Find repeated openings and word sequences between texts of one language.

    Args:
        texts: ``(id, text)`` pairs; empty texts are ignored.

    Returns:
        ``[{"id", "warnings": [{"type", "phrase", "other_ids"}]}]`` for texts with
        warnings only, ascending by id; warnings sorted by type, then phrase, at
        most :data:`MAX_WARNINGS` per text.
    """
    phrases = {pk: _phrases(text) for pk, text in texts if strip_tags(text).strip()}
    by_opening: dict[str, set[int]] = defaultdict(set)
    by_sequence: dict[str, set[int]] = defaultdict(set)
    for pk, found in phrases.items():
        for phrase in found.openings:
            by_opening[phrase].add(pk)
        for phrase in found.sequences:
            by_sequence[phrase].add(pk)
    results: list[dict[str, Any]] = []
    for pk in sorted(phrases):
        found = phrases[pk]
        warnings: list[dict[str, Any]] = []
        reported: set[str] = set()
        for phrase in found.openings:
            others = sorted(by_opening[phrase] - {pk})
            if others:
                reported.add(phrase)
                warnings.append({"type": "opening", "phrase": phrase, "other_ids": others})
        for phrase in found.sequences:
            others = sorted(by_sequence[phrase] - {pk})
            if others and found.leading.get(phrase) not in reported:
                warnings.append({"type": "sequence", "phrase": phrase, "other_ids": others})
        if warnings:
            warnings.sort(key=lambda w: (w["type"], w["phrase"]))
            results.append({"id": pk, "warnings": warnings[:MAX_WARNINGS]})
    return results
