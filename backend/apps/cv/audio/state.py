"""Derived state of a speech text (contract section 2, "Abgeleiteter Zustand").

Order of the checks:

1. ``status == draft`` -> ``draft``
2. chapter text whose chapter changed after the approval -> ``stale``
3. a clip with the current hash exists -> ``generated``
4. otherwise ``approved``
"""

from __future__ import annotations

from collections.abc import Collection, Iterable
from typing import Any, Final

from apps.cv import models

from .constants import DEFAULT_VOICE_SETTINGS
from .hashing import chapter_source_hash, text_hash

DRAFT: Final = "draft"
APPROVED: Final = "approved"
GENERATED: Final = "generated"
STALE: Final = "stale"
STATES: Final = (DRAFT, APPROVED, GENERATED, STALE)

#: Audio match of a speech text: its clip fits the current text, voice, model and
#: settings / only an older clip exists / no clip at all.
AUDIO_CURRENT: Final = "current"
AUDIO_OUTDATED: Final = "outdated"
AUDIO_NONE: Final = "none"
AUDIO_MATCHES: Final = (AUDIO_CURRENT, AUDIO_OUTDATED, AUDIO_NONE)
#: What can differ between an older clip and the current state.
AUDIO_DIFFS: Final = ("text", "voice", "model", "settings")


def primary_person(*, published_only: bool) -> models.Person | None:
    """Return the owner of the CV (the first person by ``order``).

    Args:
        published_only: True for public requests (first published person).

    Returns:
        The person, or None if there is none.
    """
    qs = models.Person.objects.order_by("order", "id")
    if published_only:
        qs = qs.filter(is_published=True)
    return qs.first()


def current_hash(st: models.SpeechText, person: models.Person) -> str:
    """Return the clip hash the speech text would have now.

    Args:
        st: Speech text.
        person: Owner whose voice and model are used.

    Returns:
        :func:`~apps.cv.audio.hashing.text_hash` of text, voice, model and settings.
    """
    return text_hash(
        st.text, person.radio_voice_id, person.radio_audio_model, DEFAULT_VOICE_SETTINGS
    )


def is_stale(st: models.SpeechText) -> bool:
    """True if ``st`` is a chapter text whose chapter changed after the approval."""
    if st.kind != models.SpeechText.Kind.CHAPTER or st.chapter is None:
        return False
    return chapter_source_hash(st.chapter, st.lang) != st.approved_source_hash


def speech_state(st: models.SpeechText, person: models.Person, clip_hashes: Collection[str]) -> str:
    """Return the derived state of one speech text.

    Args:
        st: Speech text (with ``chapter`` loaded for chapter texts).
        person: Owner whose voice and model are used.
        clip_hashes: Hashes of the existing clips (at least the relevant one).

    Returns:
        ``draft``, ``stale``, ``generated`` or ``approved``.
    """
    if st.status == models.SpeechText.Status.DRAFT:
        return DRAFT
    if is_stale(st):
        return STALE
    if current_hash(st, person) in clip_hashes:
        return GENERATED
    return APPROVED


def clips_for(
    texts: Iterable[models.SpeechText], person: models.Person
) -> dict[str, models.AudioClip]:
    """Load the clips of the current hashes of ``texts`` with one query.

    Args:
        texts: Speech texts.
        person: Owner whose voice and model are used.

    Returns:
        Clip by ``text_hash``.
    """
    hashes = {current_hash(st, person) for st in texts}
    if not hashes:
        return {}
    return {clip.text_hash: clip for clip in models.AudioClip.objects.filter(text_hash__in=hashes)}


def used_hashes(person: models.Person | None) -> set[str]:
    """Return the current hashes of all speech texts (one query).

    A clip is orphan (contract: no speech text, or its hash is no longer the
    current hash of its text) when its ``text_hash`` is not in this set. Checking
    against every text also keeps a clip that a second text with the same words
    still uses.

    Args:
        person: Owner whose voice and model are used (None: no text uses a clip).

    Returns:
        Set of SHA-256 hex digests.
    """
    if person is None:
        return set()
    return {current_hash(st, person) for st in models.SpeechText.objects.only("text")}


def latest_clips(texts: Iterable[models.SpeechText]) -> dict[int, models.AudioClip]:
    """Load the newest clip generated for each of ``texts`` with one query.

    Args:
        texts: Speech texts.

    Returns:
        Newest clip by speech text id; texts without any clip are missing.
    """
    ids = [st.pk for st in texts]
    if not ids:
        return {}
    newest: dict[int, models.AudioClip] = {}
    for clip in models.AudioClip.objects.filter(speech_text_id__in=ids).order_by(
        "speech_text_id", "-created_at", "-id"
    ):
        assert clip.speech_text_id is not None
        newest.setdefault(clip.speech_text_id, clip)
    return newest


def audio_match(
    st: models.SpeechText,
    person: models.Person,
    current: models.AudioClip | None,
    latest: models.AudioClip | None,
) -> dict[str, Any]:
    """Tell whether the radio has a clip that fits the speech text as it is now.

    Args:
        st: Speech text.
        person: Owner whose voice and model are used.
        current: Clip of the current hash, if any.
        latest: Newest clip generated for this text, if any.

    Returns:
        ``{"match": "current" | "outdated" | "none", "differs": [...]}``;
        ``differs`` lists what changed since ``latest`` (text, voice, model,
        settings) and is empty unless the match is ``outdated``.
    """
    if current is not None:
        return {"match": AUDIO_CURRENT, "differs": []}
    if latest is None:
        return {"match": AUDIO_NONE, "differs": []}
    checks = {
        "text": latest.text != st.text,
        "voice": latest.voice_id != person.radio_voice_id,
        "model": latest.model != person.radio_audio_model,
        "settings": latest.settings != DEFAULT_VOICE_SETTINGS,
    }
    return {"match": AUDIO_OUTDATED, "differs": [name for name in AUDIO_DIFFS if checks[name]]}
