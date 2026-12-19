"""Who may hear which clip: ``audio`` block of ``/api/cv/`` and level of clip files.

Chapter clips follow the visibility of their chapter exactly like
:func:`apps.cv.chapters_api.visible_chapters` (``public`` always, ``key`` only with
a valid access key, ``private`` only in the admin). Station, intro and outro clips
are ``public``. Only texts in the state ``generated`` and in an enabled language
are delivered.

Two independent switches of the person decide which part speaks at all:
``radio_audio_show_enabled`` (stations, "Start show") and
``radio_audio_timetravel_enabled`` (chapters, intro and outro, "Time travel podcast").
"""

from __future__ import annotations

from typing import Any

from django.db.models import Q

from apps.cv import media_access, models

from . import state

_Visibility = models.Chapter.Visibility
_Kind = models.SpeechText.Kind


def _chapter_level(chapter: models.Chapter) -> str:
    if chapter.visibility == _Visibility.PUBLIC:
        return media_access.PUBLIC
    if chapter.visibility == _Visibility.KEY:
        return media_access.KEY
    return media_access.PRIVATE


def show_on(person: models.Person) -> bool:
    """True when the station speech ("Start show") is switched on."""
    return bool(person.radio_audio_show_enabled)


def timetravel_on(person: models.Person) -> bool:
    """True when the time travel speech (chapters, intro, outro) is switched on."""
    return bool(person.radio_audio_timetravel_enabled)


def any_on(person: models.Person) -> bool:
    """True when at least one of the two audio switches is on."""
    return show_on(person) or timetravel_on(person)


def _kinds_on(person: models.Person) -> list[str]:
    kinds: list[str] = []
    if show_on(person):
        kinds.append(_Kind.STATION)
    if timetravel_on(person):
        kinds.extend([_Kind.CHAPTER, _Kind.INTRO, _Kind.OUTRO])
    return kinds


def _text_level(st: models.SpeechText) -> str:
    if st.kind == _Kind.CHAPTER and st.chapter is not None:
        return _chapter_level(st.chapter)
    return media_access.PUBLIC


def audio_payload(
    person: models.Person, *, access_granted: bool, include_private: bool
) -> dict[str, Any] | None:
    """Build the ``audio`` block of the CV payload (two queries, independent of size).

    Args:
        person: Owner of the CV.
        access_granted: True with a valid access key (or the admin endpoint).
        include_private: True only for the admin endpoint (adds ``private`` chapters).

    Returns:
        ``None`` when both switches are off, else ``{"show", "timetravel", "langs",
        "stations", "chapters", "intro", "outro", "durations"}`` with clip URLs; missing
        clips are missing keys (never null or empty). ``durations`` maps a clip URL to
        its length [ms] (only clips whose length is known). ``stations`` stays empty while the
        show is off, ``chapters``, ``intro`` and ``outro`` while time travel is off.
    """
    if not any_on(person):
        return None
    langs = [lang for lang in person.radio_audio_langs if lang in ("de", "en")]
    allowed = [_Visibility.PUBLIC]
    if access_granted:
        allowed.append(_Visibility.KEY)
    if include_private:
        allowed.append(_Visibility.PRIVATE)
    texts = list(
        models.SpeechText.objects.filter(
            status=models.SpeechText.Status.APPROVED, lang__in=langs, kind__in=_kinds_on(person)
        )
        .filter(
            Q(chapter__isnull=True) | Q(chapter__person=person, chapter__visibility__in=allowed)
        )
        .select_related("chapter")
    )
    clips = state.clips_for(texts, person)
    payload: dict[str, Any] = {
        "show": show_on(person),
        "timetravel": timetravel_on(person),
        "langs": langs,
        "stations": {},
        "chapters": {},
        "intro": {},
        "outro": {},
        "durations": {},
    }
    for st in texts:
        if state.speech_state(st, person, clips) != state.GENERATED:
            continue
        clip = clips[state.current_hash(st, person)]
        url = media_access.path_url(
            str(clip.file.name),
            storage_url=str(clip.file.url),
            level=_text_level(st),
            access_granted=access_granted,
        )
        assert url is not None  # key chapters are only loaded with access
        if clip.duration_ms is not None:
            payload["durations"][url] = clip.duration_ms
        if st.kind == _Kind.OUTRO:
            payload["outro"][st.lang] = url
            continue
        section, key = {
            _Kind.CHAPTER: ("chapters", str(st.chapter_id)),
            _Kind.STATION: ("stations", st.key),
            _Kind.INTRO: ("intro", st.key),
        }[models.SpeechText.Kind(st.kind)]
        payload[section].setdefault(key, {})[st.lang] = url
    return payload


def clip_level(clip: models.AudioClip) -> str:
    """Return the access level of a clip file.

    ``private`` when no speech text uses the clip (orphan), its text is not
    ``generated``, the switch of its part is off (show for station texts, time
    travel for chapter, intro and outro texts) or its language is not enabled;
    otherwise the
    chapter visibility for chapter clips and ``public`` for station, intro and
    outro clips. When several texts share the clip, the least strict level wins;
    chapter texts of another person do not count (same rule as :func:`audio_payload`).

    Args:
        clip: Stored clip.

    Returns:
        ``public``, ``key`` or ``private``.
    """
    person = state.primary_person(published_only=True)
    if person is None or not any_on(person):
        return media_access.PRIVATE
    candidates = (
        models.SpeechText.objects.filter(
            text=clip.text, lang__in=person.radio_audio_langs, kind__in=_kinds_on(person)
        )
        .filter(Q(chapter__isnull=True) | Q(chapter__person=person))
        .select_related("chapter")
    )
    clips = {clip.text_hash}
    levels = [
        _text_level(st)
        for st in candidates
        if state.current_hash(st, person) == clip.text_hash
        and state.speech_state(st, person, clips) == state.GENERATED
    ]
    if not levels:
        return media_access.PRIVATE
    return min(levels, key=["public", "key", "private"].index)
