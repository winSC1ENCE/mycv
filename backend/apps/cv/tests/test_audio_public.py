"""Audio U5: ``audio`` block of ``/api/cv/``, clip delivery per channel, privacy section."""

from __future__ import annotations

import datetime as dt
from pathlib import Path
from typing import Any

import pytest
from django.contrib.auth import get_user_model
from django.test import Client
from django.utils import timezone
from rest_framework.test import APIClient

from apps.cv import media_access, models
from apps.cv.audio import access, hashing, state

from .factories import (
    AccessKeyFactory,
    AudioClipFactory,
    ChapterFactory,
    PersonFactory,
    SpeechTextFactory,
)

pytestmark = pytest.mark.django_db

AUDIO = b"0123456789"


@pytest.fixture(autouse=True)
def media_root(settings: Any, tmp_path: Path) -> Path:
    settings.MEDIA_ROOT = tmp_path
    return tmp_path


@pytest.fixture()
def person() -> models.Person:
    return PersonFactory(
        radio_audio_show_enabled=True, radio_audio_timetravel_enabled=True, radio_voice_id="abc"
    )


def _approved(**kwargs: Any) -> models.SpeechText:
    st = SpeechTextFactory(status="approved", **kwargs)
    if st.chapter is not None:
        st.approved_source_hash = hashing.chapter_source_hash(st.chapter, st.lang)
        st.save()
    return st


def _generated(person: models.Person, **kwargs: Any) -> tuple[models.SpeechText, models.AudioClip]:
    st = _approved(**kwargs)
    clip = AudioClipFactory(
        text_hash=state.current_hash(st, person),
        speech_text=st,
        text=st.text,
        lang=st.lang,
        file__data=AUDIO,
    )
    return st, clip


def _chapter_text(
    person: models.Person, visibility: str, lang: str = "de"
) -> tuple[models.Chapter, models.AudioClip]:
    chapter = ChapterFactory(person=person, visibility=visibility, title=f"T {visibility}")
    _st, clip = _generated(person, kind="chapter", chapter=chapter, key="", lang=lang)
    return chapter, clip


def _valid_key(person: models.Person) -> str:
    key: str = AccessKeyFactory(
        person=person, expires_at=timezone.now() + dt.timedelta(days=1)
    ).token
    return key


def _staff() -> Client:
    user = get_user_model().objects.create_user("staff", password="x", is_staff=True)
    client = Client()
    client.force_login(user)
    return client


# ---------------------------------------------------------------- payload


def _switch(person: models.Person, *, show: bool, timetravel: bool) -> None:
    person.radio_audio_show_enabled = show
    person.radio_audio_timetravel_enabled = timetravel
    person.save()


def test_audio_null_when_off(person: models.Person) -> None:
    _switch(person, show=False, timetravel=False)
    _generated(person)
    assert APIClient().get("/api/cv/").json()["audio"] is None


def test_audio_payload_shape_only_generated(person: models.Person) -> None:
    _st, role = _generated(person, kind="station", key="role", lang="de")
    _generated(person, kind="station", key="role", lang="en")
    _generated(person, kind="intro", key="all", lang="de")
    _generated(person, kind="intro", key="work", lang="en")
    _generated(person, kind="outro", key="all", lang="en")
    _approved(kind="station", key="stack", lang="de")  # approved, no clip
    SpeechTextFactory(kind="station", key="exp", lang="de")  # draft
    audio = APIClient().get("/api/cv/").json()["audio"]
    assert audio["show"] is True and audio["timetravel"] is True
    assert audio["langs"] == ["de", "en"]
    assert set(audio["stations"]) == {"role"}
    assert audio["stations"]["role"]["de"] == f"/media/{role.file.name}"
    assert set(audio["stations"]["role"]) == {"de", "en"}
    assert set(audio["intro"]) == {"all", "work"} and set(audio["intro"]["all"]) == {"de"}
    assert set(audio["outro"]) == {"en"}
    assert audio["chapters"] == {}


def test_audio_payload_empty_maps_and_langs(person: models.Person) -> None:
    person.radio_audio_langs = ["en"]
    person.save()
    _generated(person, kind="station", key="role", lang="de")
    audio = APIClient().get("/api/cv/").json()["audio"]
    assert audio == {
        "show": True,
        "timetravel": True,
        "langs": ["en"],
        "stations": {},
        "chapters": {},
        "intro": {},
        "outro": {},
        "durations": {},
    }


def test_audio_payload_per_switch(person: models.Person) -> None:
    """Show switch = stations only, time travel switch = chapters, intro, outro only."""
    chapter, _clip = _chapter_text(person, "public")
    _generated(person, kind="station", key="role", lang="de")
    _generated(person, kind="intro", key="all", lang="de")
    _generated(person, kind="outro", key="all", lang="de")

    _switch(person, show=True, timetravel=False)
    audio = APIClient().get("/api/cv/").json()["audio"]
    assert (audio["show"], audio["timetravel"]) == (True, False)
    assert set(audio["stations"]) == {"role"}
    assert (audio["chapters"], audio["intro"], audio["outro"]) == ({}, {}, {})

    _switch(person, show=False, timetravel=True)
    audio = APIClient().get("/api/cv/").json()["audio"]
    assert (audio["show"], audio["timetravel"]) == (False, True)
    assert audio["stations"] == {}
    assert set(audio["chapters"]) == {str(chapter.pk)}
    assert set(audio["intro"]) == {"all"} and set(audio["outro"]) == {"de"}


@pytest.mark.parametrize("with_key", [False, True])
def test_speech_text_and_voice_never_public(person: models.Person, with_key: bool) -> None:
    """Neither a speech text nor the voice id leaks into ``/api/cv/`` (both switches on)."""
    texts = {
        "station": "Stationstext role sagt etwas Unverwechselbares.",
        "intro": "[thoughtful] Introtext mit Zeitreise Kennung.",
        "outro": "Outrotext Abschied Kennung [short pause] tschuess.",
        "public": "Kapiteltext oeffentlich Kennung eins.",
        "key": "Kapiteltext Schluessel Kennung zwei.",
        "private": "Kapiteltext privat Kennung drei.",
        "draft": "Entwurfstext Kennung vier.",
    }
    person.radio_voice_id = "SecretVoice42"
    person.save()
    _generated(person, kind="station", key="role", text=texts["station"])
    _generated(person, kind="intro", key="all", text=texts["intro"])
    _generated(person, kind="outro", key="all", text=texts["outro"])
    for visibility in ("public", "key", "private"):
        chapter = ChapterFactory(person=person, visibility=visibility)
        _generated(person, kind="chapter", chapter=chapter, key="", text=texts[visibility])
    SpeechTextFactory(kind="station", key="stack", text=texts["draft"])
    params = {"key": _valid_key(person)} if with_key else {}
    resp = APIClient().get("/api/cv/", params)
    assert resp.status_code == 200
    body = resp.content.decode("utf-8")
    assert resp.json()["audio"]["stations"]  # the block is there
    for text in texts.values():
        assert text not in body
        for fragment in ("Kennung", "Unverwechselbares"):
            assert fragment not in body
    assert "SecretVoice42" not in body


def test_audio_payload_chapter_visibility_per_channel(person: models.Person) -> None:
    public, public_clip = _chapter_text(person, "public")
    keyed, keyed_clip = _chapter_text(person, "key")
    private, _private_clip = _chapter_text(person, "private")
    stale, _ = _chapter_text(person, "public", lang="en")
    stale.title = "changed"
    stale.save()

    anon = APIClient().get("/api/cv/").json()["audio"]["chapters"]
    assert anon == {str(public.pk): {"de": f"/media/{public_clip.file.name}"}}

    bad = APIClient().get("/api/cv/", {"key": "wrong"}).json()["audio"]["chapters"]
    assert set(bad) == {str(public.pk)}

    with_key = APIClient().get("/api/cv/", {"key": _valid_key(person)}).json()["audio"]
    assert set(with_key["chapters"]) == {str(public.pk), str(keyed.pk)}
    keyed_url = with_key["chapters"][str(keyed.pk)]["de"]
    assert keyed_url.startswith(f"/media/{keyed_clip.file.name}?sig=")
    assert with_key["chapters"][str(public.pk)]["de"] == f"/media/{public_clip.file.name}"

    staff = APIClient()
    staff.force_authenticate(get_user_model().objects.create_user("a", password="x", is_staff=True))
    admin = staff.get("/api/admin/cv/").json()["audio"]["chapters"]
    assert set(admin) == {str(public.pk), str(keyed.pk), str(private.pk)}
    assert "?sig=" in admin[str(private.pk)]["de"]


def test_audio_payload_constant_queries(
    person: models.Person, django_assert_num_queries: Any
) -> None:
    for visibility in ("public", "key", "public"):
        _chapter_text(person, visibility)
    _generated(person, kind="station", key="role")
    with django_assert_num_queries(2):
        access.audio_payload(person, access_granted=True, include_private=False)


# ---------------------------------------------------------------- clip level


def test_clip_level(person: models.Person) -> None:
    _public, public_clip = _chapter_text(person, "public")
    _keyed, keyed_clip = _chapter_text(person, "key")
    _private, private_clip = _chapter_text(person, "private")
    _st, station_clip = _generated(person, kind="station", key="role")
    orphan = AudioClipFactory(text="Gone")
    assert access.clip_level(public_clip) == media_access.PUBLIC
    assert access.clip_level(keyed_clip) == media_access.KEY
    assert access.clip_level(private_clip) == media_access.PRIVATE
    assert access.clip_level(station_clip) == media_access.PUBLIC
    assert access.clip_level(orphan) == media_access.PRIVATE
    person.radio_audio_langs = ["en"]
    person.save()
    assert access.clip_level(station_clip) == media_access.PRIVATE
    person.radio_audio_langs = ["de", "en"]
    _switch(person, show=False, timetravel=True)
    assert access.clip_level(station_clip) == media_access.PRIVATE
    assert access.clip_level(public_clip) == media_access.PUBLIC
    _switch(person, show=True, timetravel=False)
    assert access.clip_level(station_clip) == media_access.PUBLIC
    assert access.clip_level(public_clip) == media_access.PRIVATE
    _switch(person, show=False, timetravel=False)
    assert access.clip_level(station_clip) == media_access.PRIVATE
    models.Person.objects.update(is_published=False)
    assert access.clip_level(station_clip) == media_access.PRIVATE


def test_clip_level_shared_clip_least_strict(person: models.Person) -> None:
    """Two texts with the same words share one clip; the public use wins."""
    chapter = ChapterFactory(person=person, visibility="key")
    st, clip = _generated(person, kind="chapter", chapter=chapter, key="", text="Gleich.")
    assert access.clip_level(clip) == media_access.KEY
    _approved(kind="station", key="role", text="Gleich.")
    assert access.clip_level(clip) == media_access.PUBLIC
    st.status = "draft"
    st.save()
    assert access.clip_level(clip) == media_access.PUBLIC


def test_clip_level_ignores_chapters_of_another_person(person: models.Person) -> None:
    """A public chapter of another person with the same words does not open a key clip."""
    chapter = ChapterFactory(person=person, visibility="key")
    _st, clip = _generated(person, kind="chapter", chapter=chapter, key="", text="Gleich.")
    other = PersonFactory(order=person.order + 1)
    foreign = ChapterFactory(person=other, visibility="public")
    _approved(kind="chapter", chapter=foreign, key="", text="Gleich.")
    assert access.clip_level(clip) == media_access.KEY


# ---------------------------------------------------------------- delivery


def _url(clip: models.AudioClip) -> str:
    return f"/media/{clip.file.name}"


def test_serve_public_clip_with_ranges(person: models.Person) -> None:
    _st, clip = _generated(person, kind="station", key="role")
    full = Client().get(_url(clip))
    assert full.status_code == 200
    assert b"".join(full.streaming_content) == AUDIO
    assert full["Content-Type"] == "audio/mpeg"
    assert full["Accept-Ranges"] == "bytes"
    assert full["Cache-Control"] == "public, max-age=3600"
    part = Client().get(_url(clip), HTTP_RANGE="bytes=2-5")
    assert part.status_code == 206
    assert part.content == b"2345"
    assert part["Content-Range"] == "bytes 2-5/10"
    assert part["Accept-Ranges"] == "bytes" and part["Content-Type"] == "audio/mpeg"
    tail = Client().get(_url(clip), HTTP_RANGE="bytes=7-")
    assert (tail.status_code, tail.content, tail["Content-Range"]) == (206, b"789", "bytes 7-9/10")
    clamp = Client().get(_url(clip), HTTP_RANGE="bytes=8-99")
    assert (clamp.status_code, clamp.content) == (206, b"89")
    suffix = Client().get(_url(clip), HTTP_RANGE="bytes=-3")
    assert (suffix.status_code, suffix.content, suffix["Content-Range"]) == (
        206,
        b"789",
        "bytes 7-9/10",
    )
    longer = Client().get(_url(clip), HTTP_RANGE="bytes=-99")
    assert (longer.status_code, longer.content) == (206, AUDIO)
    for bad in ("bytes=10-", "bytes=10-12", "bytes=-0"):
        resp = Client().get(_url(clip), HTTP_RANGE=bad)
        assert resp.status_code == 416, bad
        assert resp["Content-Range"] == "bytes */10"
        assert resp["Cache-Control"] == "public, max-age=3600"
    # RFC 9110, section 14.2: a Range the server does not support is ignored (200, whole file).
    for ignored in ("bytes=5-2", "bytes=0-1,4-5", "items=0-1", "bytes=-", "bytes=x-"):
        resp = Client().get(_url(clip), HTTP_RANGE=ignored)
        assert resp.status_code == 200, ignored
        assert b"".join(resp.streaming_content) == AUDIO
        assert resp["Accept-Ranges"] == "bytes" and resp["Content-Type"] == "audio/mpeg"


def test_parse_range_empty_file() -> None:
    with pytest.raises(media_access.RangeNotSatisfiable):
        media_access.parse_range("bytes=-1", 0)
    with pytest.raises(media_access.RangeNotSatisfiable):
        media_access.parse_range("bytes=0-", 0)
    assert media_access.parse_range("bytes=0-0", 1) == (0, 0)


def test_serve_chapter_clip_per_channel(person: models.Person) -> None:
    _public, public_clip = _chapter_text(person, "public")
    _keyed, keyed_clip = _chapter_text(person, "key")
    _private, private_clip = _chapter_text(person, "private")
    assert Client().get(_url(public_clip)).status_code == 200
    assert Client().get(_url(keyed_clip)).status_code == 404
    assert Client().get(_url(keyed_clip), {"sig": "forged"}).status_code == 404
    signed = media_access.signed_media_url(str(keyed_clip.file.name))
    ok = Client().get(signed)
    assert ok.status_code == 200 and ok["Cache-Control"] == "private, no-store"
    assert Client().get(_url(private_clip)).status_code == 404
    private_signed = media_access.signed_media_url(str(private_clip.file.name))
    assert Client().get(private_signed).status_code == 404
    assert _staff().get(_url(private_clip)).status_code == 200


def test_serve_clip_orphan_off_and_missing(person: models.Person, media_root: Path) -> None:
    orphan = AudioClipFactory(text="Gone", file__data=AUDIO)
    assert Client().get(_url(orphan)).status_code == 404
    staff = _staff()
    assert staff.get(_url(orphan)).status_code == 200
    _st, clip = _generated(person, kind="station", key="role")
    _switch(person, show=False, timetravel=True)
    assert Client().get(_url(clip)).status_code == 404
    assert staff.get(_url(clip)).status_code == 200
    assert Client().get("/media/audio/unknown.mp3").status_code == 404
    (media_root / str(clip.file.name)).unlink()
    assert staff.get(_url(clip)).status_code == 404


# ---------------------------------------------------------------- privacy section


def test_privacy_audio_section_hidden_while_off(person: models.Person) -> None:
    def keys() -> list[str]:
        return [s["key"] for s in APIClient().get("/api/privacy-sections/").json()]

    assert "audio" in keys()
    _switch(person, show=False, timetravel=True)
    assert "audio" in keys()
    _switch(person, show=True, timetravel=False)
    assert "audio" in keys()
    _switch(person, show=False, timetravel=False)
    assert "audio" not in keys()
    models.Person.objects.update(
        is_published=False, radio_audio_show_enabled=True, radio_audio_timetravel_enabled=True
    )
    assert "audio" not in keys()
    staff = APIClient()
    staff.force_authenticate(get_user_model().objects.create_user("b", password="x", is_staff=True))
    admin_keys = [s["key"] for s in staff.get("/api/admin/privacy-sections/").json()["results"]]
    assert "audio" in admin_keys
