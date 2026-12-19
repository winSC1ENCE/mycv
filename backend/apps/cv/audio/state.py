"""Derived state of a speech text (contract section 2, "Abgeleiteter Zustand").

Order of the checks:

1. ``status == draft`` -> ``draft``
2. chapter text whose chapter changed after the approval -> ``stale``
3. a clip with the current hash exists -> ``generated``
4. otherwise ``approved``
"""

from __future__ import annotations

from collections.abc import Collection, Iterable
from typing import Final

from apps.cv import models

from .constants import DEFAULT_VOICE_SETTINGS
from .hashing import chapter_source_hash, text_hash

DRAFT: Final = "draft"
APPROVED: Final = "approved"
GENERATED: Final = "generated"
STALE: Final = "stale"
STATES: Final = (DRAFT, APPROVED, GENERATED, STALE)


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
