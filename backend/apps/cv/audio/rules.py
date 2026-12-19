"""Validation of the target of a speech text (kind, chapter, key, lang)."""

from __future__ import annotations

from .constants import AUDIO_LANGS, INTRO_KEYS, OUTRO_KEYS, STATION_KEYS

#: Allowed ``key`` values per kind; ``chapter`` texts have an empty key.
KEYS_BY_KIND: dict[str, tuple[str, ...]] = {
    "chapter": ("",),
    "station": STATION_KEYS,
    "intro": INTRO_KEYS,
    "outro": OUTRO_KEYS,
}


def target_errors(kind: str, has_chapter: bool, key: str, lang: str) -> dict[str, str]:
    """Check the target fields of a speech text.

    Rules: ``chapter`` is set exactly when ``kind == "chapter"`` (then ``key`` is
    empty); ``station``, ``intro`` and ``outro`` need a key of their own list.

    Args:
        kind: ``chapter``, ``station``, ``intro`` or ``outro``.
        has_chapter: True when a chapter is linked.
        key: Station, intro or outro key; empty for chapter texts.
        lang: ``de`` or ``en``.

    Returns:
        Field name to error message; empty when everything is valid.
    """
    errors: dict[str, str] = {}
    if kind not in KEYS_BY_KIND:
        errors["kind"] = f"Must be one of {sorted(KEYS_BY_KIND)}."
        return errors
    if lang not in AUDIO_LANGS:
        errors["lang"] = f"Must be one of {list(AUDIO_LANGS)}."
    if kind == "chapter" and not has_chapter:
        errors["chapter"] = "A chapter text needs a chapter."
    elif kind != "chapter" and has_chapter:
        errors["chapter"] = "Only chapter texts have a chapter."
    if key not in KEYS_BY_KIND[kind]:
        allowed = [k for k in KEYS_BY_KIND[kind] if k]
        errors["key"] = (
            "A chapter text has no key." if kind == "chapter" else f"Must be one of {allowed}."
        )
    return errors
