"""Audio U5: staff-only admin API (speech texts, settings, summary, clips, cleanup)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from apps.cv import models
from apps.cv.audio import hashing, state

from .factories import AudioClipFactory, ChapterFactory, PersonFactory, SpeechTextFactory

pytestmark = pytest.mark.django_db

BASE = "/api/admin/speech-texts/"


@pytest.fixture(autouse=True)
def media_root(settings: Any, tmp_path: Path) -> Path:
    settings.MEDIA_ROOT = tmp_path
    return tmp_path


@pytest.fixture()
def person() -> models.Person:
    return PersonFactory(
        radio_audio_show_enabled=True, radio_audio_timetravel_enabled=True, radio_voice_id="abc"
    )


@pytest.fixture()
def staff() -> APIClient:
    client = APIClient()
    client.force_authenticate(
        get_user_model().objects.create_user("s", password="x", is_staff=True)
    )
    return client


def _clip(st: models.SpeechText, person: models.Person) -> models.AudioClip:
    return AudioClipFactory(text_hash=state.current_hash(st, person), speech_text=st, text=st.text)


@pytest.mark.parametrize(
    ("method", "url"),
    [
        ("get", BASE),
        ("post", BASE),
        ("get", f"{BASE}repetitions/"),
        ("get", "/api/admin/audio/settings/"),
        ("patch", "/api/admin/audio/settings/"),
        ("get", "/api/admin/audio/summary/"),
        ("get", "/api/admin/audio/plan/"),
        ("post", "/api/admin/audio/generate/"),
        ("get", "/api/admin/audio/clips/"),
        ("get", "/api/admin/audio/cleanup/"),
        ("post", "/api/admin/audio/cleanup/"),
    ],
)
def test_anonymous_and_non_staff_are_refused(person: models.Person, method: str, url: str) -> None:
    assert getattr(APIClient(), method)(url).status_code == 403
    user = APIClient()
    user.force_authenticate(get_user_model().objects.create_user("u", password="x"))
    assert getattr(user, method)(url).status_code == 403


def test_no_person_answers_404(staff: APIClient) -> None:
    assert staff.get(BASE).status_code == 404
    assert staff.get("/api/admin/audio/settings/").status_code == 404


# ---------------------------------------------------------------- speech texts CRUD


def test_create_list_filter_and_read_shape(person: models.Person, staff: APIClient) -> None:
    chapter = ChapterFactory(person=person, title="Engineer", title_de="Ingenieur")
    made = staff.post(
        BASE,
        {"kind": "chapter", "chapter": chapter.pk, "lang": "de", "text": "  Hallo Welt.  "},
        format="json",
    )
    assert made.status_code == 201, made.content
    body = made.json()
    assert body["text"] == "Hallo Welt." and body["status"] == "draft"
    assert body["state"] == "draft" and body["clip"] is None and body["key"] == ""
    assert body["chapter_title"] == "Ingenieur"
    assert body["source_hash"] == hashing.chapter_source_hash(chapter, "de")
    assert body["characters"] == 11 and body["estimated_seconds"] == 0.7
    en = staff.post(
        BASE, {"kind": "chapter", "chapter": chapter.pk, "lang": "en", "text": ""}, format="json"
    ).json()
    assert en["chapter_title"] == "Engineer"
    station = staff.post(
        BASE, {"kind": "station", "key": "role", "lang": "en", "text": "Hi."}, format="json"
    ).json()
    assert station["chapter_title"] == "" and station["source_hash"] == ""
    everything = staff.get(BASE).json()
    assert isinstance(everything, list) and len(everything) == 3
    assert [t["id"] for t in staff.get(BASE, {"kind": "station"}).json()] == [station["id"]]
    by_chapter = staff.get(BASE, {"kind": "chapter", "chapter": chapter.pk}).json()
    assert {t["lang"] for t in by_chapter} == {"de", "en"}
    assert len(staff.get(BASE, {"lang": "en", "status": "draft"}).json()) == 2
    assert len(staff.get(BASE, {"key": "role"}).json()) == 1
    assert staff.get(BASE, {"chapter": "x"}).status_code == 400
    assert staff.get(f"{BASE}{station['id']}/").json()["text"] == "Hi."
    assert staff.put(f"{BASE}{station['id']}/", {}, format="json").status_code == 405
    assert staff.delete(f"{BASE}{station['id']}/").status_code == 204


def test_create_validation_and_duplicate(person: models.Person, staff: APIClient) -> None:
    chapter = ChapterFactory(person=person)
    bad = staff.post(BASE, {"kind": "station", "key": "nope", "lang": "de"}, format="json")
    assert bad.status_code == 400 and "key" in bad.json()
    no_chapter = staff.post(BASE, {"kind": "chapter", "lang": "de"}, format="json")
    assert "chapter" in no_chapter.json()
    assert staff.post(BASE, {"kind": "x", "lang": "de"}, format="json").status_code == 400
    too_long = staff.post(
        BASE, {"kind": "outro", "key": "all", "lang": "de", "text": "x" * 2001}, format="json"
    )
    assert too_long.status_code == 400 and "text" in too_long.json()
    for body in (
        {"kind": "outro", "key": "all", "lang": "de"},
        {"kind": "chapter", "chapter": chapter.pk, "lang": "de"},
    ):
        assert staff.post(BASE, body, format="json").status_code == 201
        dup = staff.post(BASE, body, format="json")
        assert dup.status_code == 400
        assert dup.json()["code"] == "duplicate"


def test_create_race_duplicate_answers_duplicate(
    person: models.Person, staff: APIClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    SpeechTextFactory(kind="outro", key="all", lang="de")
    from apps.cv.audio import serializers as audio_serializers

    def no_check(self: Any, attrs: dict[str, Any]) -> dict[str, Any]:
        return {**attrs, "key": attrs.get("key", ""), "text": ""}

    monkeypatch.setattr(audio_serializers.SpeechTextCreateSerializer, "validate", no_check)
    dup = staff.post(BASE, {"kind": "outro", "key": "all", "lang": "de"}, format="json")
    assert dup.status_code == 400 and dup.json()["code"] == "duplicate"


def test_patch_text_resets_approval_and_target_is_read_only(
    person: models.Person, staff: APIClient
) -> None:
    chapter = ChapterFactory(person=person)
    st = SpeechTextFactory(kind="chapter", chapter=chapter, key="", text="Alt.")
    url = f"{BASE}{st.pk}/"
    approved = staff.post(f"{url}approve/", {}, format="json").json()
    assert approved["status"] == "approved" and approved["approved_at"]
    same = staff.patch(url, {"text": " Alt. "}, format="json").json()
    assert same["status"] == "approved"
    changed = staff.patch(url, {"text": "Neu."}, format="json").json()
    assert changed["status"] == "draft" and changed["approved_at"] is None
    assert changed["approved_source_hash"] == ""
    for field, value in (("kind", "station"), ("lang", "en"), ("key", "role"), ("chapter", None)):
        resp = staff.patch(url, {"text": "x", field: value}, format="json")
        assert resp.status_code == 400 and field in resp.json(), field
    unchanged = staff.patch(
        url, {"text": "Neu!", "kind": "chapter", "chapter": chapter.pk, "key": ""}, format="json"
    )
    assert unchanged.status_code == 200
    draft = staff.patch(url, {"text": "Draft only."}, format="json").json()
    assert draft["status"] == "draft"


def test_optimistic_locking(person: models.Person, staff: APIClient) -> None:
    st = SpeechTextFactory(text="Hallo.")
    url = f"{BASE}{st.pk}/"
    old = "2000-01-01T00:00:00Z"
    for resp in (
        staff.patch(url, {"text": "x", "expected_updated_at": old}, format="json"),
        staff.post(f"{url}approve/", {"expected_updated_at": old}, format="json"),
        staff.post(f"{url}unapprove/", {"expected_updated_at": old}, format="json"),
    ):
        assert resp.status_code == 409 and resp.json()["code"] == "stale_update"
    fresh = staff.get(url).json()["updated_at"]
    ok = staff.patch(url, {"text": "y", "expected_updated_at": fresh}, format="json")
    assert ok.status_code == 200 and "expected_updated_at" not in ok.json()


def test_approve_unapprove_and_empty_text(person: models.Person, staff: APIClient) -> None:
    empty = SpeechTextFactory(kind="outro", key="all", text="")
    resp = staff.post(f"{BASE}{empty.pk}/approve/", {}, format="json")
    assert resp.status_code == 400 and resp.json()["code"] == "empty_text"
    st = SpeechTextFactory(text="Hallo.")
    approved = staff.post(f"{BASE}{st.pk}/approve/").json()
    assert approved["state"] == "approved" and approved["approved_source_hash"] == ""
    clip = _clip(st, person)
    listed = staff.get(f"{BASE}{st.pk}/").json()
    assert listed["state"] == "generated"
    assert listed["clip"]["id"] == clip.pk and listed["clip"]["url"] == clip.file.url
    back = staff.post(f"{BASE}{st.pk}/unapprove/").json()
    assert back["status"] == "draft" and back["approved_at"] is None


def test_stale_chapter_and_free_reapproval(person: models.Person, staff: APIClient) -> None:
    chapter = ChapterFactory(person=person, title_de="Ingenieur")
    st = SpeechTextFactory(kind="chapter", chapter=chapter, key="", text="Text.")
    staff.post(f"{BASE}{st.pk}/approve/")
    _clip(st, person)
    assert staff.get(f"{BASE}{st.pk}/").json()["state"] == "generated"
    chapter.summary_de = "Neu"
    chapter.save()
    stale = staff.get(f"{BASE}{st.pk}/").json()
    assert stale["state"] == "stale" and stale["source_hash"] != stale["approved_source_hash"]
    again = staff.post(f"{BASE}{st.pk}/approve/").json()
    assert again["state"] == "generated"
    plan = staff.get("/api/admin/audio/plan/").json()
    assert plan["count"] == 0 and plan["cached"] == 1


def test_repetitions_endpoint(person: models.Person, staff: APIClient) -> None:
    a = SpeechTextFactory(kind="station", key="role", lang="de", text="Er hat viel gelernt.")
    b = SpeechTextFactory(kind="station", key="stack", lang="de", text="Er hat viel gebaut.")
    c = SpeechTextFactory(kind="station", key="role", lang="en", text="He did a lot here.")
    d = SpeechTextFactory(kind="station", key="stack", lang="en", text="He did a lot there.")
    de = staff.get(f"{BASE}repetitions/", {"lang": "de"}).json()
    assert de["lang"] == "de"
    assert [r["id"] for r in de["results"]] == [a.pk, b.pk]
    assert de["results"][0]["warnings"][0] == {
        "type": "opening",
        "phrase": "er hat viel",
        "other_ids": [b.pk],
    }
    both = staff.get(f"{BASE}repetitions/").json()
    assert both["lang"] is None
    assert [r["id"] for r in both["results"]] == sorted([a.pk, b.pk, c.pk, d.pk])
    assert staff.get(f"{BASE}repetitions/", {"lang": "fr"}).status_code == 400


# ---------------------------------------------------------------- settings, summary


def test_audio_settings(person: models.Person, staff: APIClient) -> None:
    url = "/api/admin/audio/settings/"
    got = staff.get(url).json()
    assert got == {
        "radio_audio_show_enabled": True,
        "radio_audio_timetravel_enabled": True,
        "radio_voice_id": "abc",
        "radio_audio_model": "eleven_v3",
        "radio_audio_langs": ["de", "en"],
        "updated_at": got["updated_at"],
    }
    changed = staff.patch(
        url,
        {
            "radio_audio_show_enabled": False,
            "radio_voice_id": "e2eVoice",
            "radio_audio_langs": ["en", "de"],
        },
        format="json",
    )
    assert changed.status_code == 200, changed.content
    assert changed.json()["radio_audio_langs"] == ["de", "en"]
    person.refresh_from_db()
    assert person.radio_voice_id == "e2eVoice" and not person.radio_audio_show_enabled
    assert person.radio_audio_timetravel_enabled
    for body in (
        {"radio_audio_langs": []},
        {"radio_audio_langs": ["de", "de"]},
        {"radio_audio_langs": ["fr"]},
        {"radio_voice_id": "bad id"},
        {"radio_audio_model": "Bad-Model"},
    ):
        assert staff.patch(url, body, format="json").status_code == 400, body
    stale = staff.patch(
        url, {"radio_voice_id": "x", "expected_updated_at": "2000-01-01T00:00:00Z"}, format="json"
    )
    assert stale.status_code == 409


def test_audio_summary(person: models.Person, staff: APIClient) -> None:
    public = ChapterFactory(person=person, visibility="public")
    keyed = ChapterFactory(person=person, visibility="key")
    ChapterFactory(person=person, visibility="private")
    SpeechTextFactory(kind="chapter", chapter=public, key="", lang="de", text="Eins.")
    SpeechTextFactory(kind="chapter", chapter=keyed, key="", lang="en", text="")
    st = SpeechTextFactory(kind="station", key="role", status="approved", text="Zwei.")
    _clip(st, person)
    AudioClipFactory(text="orphan")
    summary = staff.get("/api/admin/audio/summary/").json()
    assert summary == {
        "show": True,
        "timetravel": True,
        "langs": ["de", "en"],
        "counts": {"draft": 2, "approved": 0, "generated": 1, "stale": 0},
        "missing": 3,
        "clips": 2,
        "orphan_clips": 1,
    }


# ---------------------------------------------------------------- clips, cleanup


def test_clips_and_cleanup(person: models.Person, staff: APIClient, media_root: Path) -> None:
    st = SpeechTextFactory(kind="intro", key="work", status="approved", text="Intro.")
    used = _clip(st, person)
    orphan = AudioClipFactory(text="Weg.")
    edited = SpeechTextFactory(kind="outro", key="all", text="Neu.")
    stale_clip = AudioClipFactory(speech_text=edited, text="Alt.")
    clips = {c["id"]: c for c in staff.get("/api/admin/audio/clips/").json()}
    assert clips[used.pk]["label"] == "intro:work" and clips[used.pk]["orphan"] is False
    assert clips[used.pk]["url"] == used.file.url
    assert clips[orphan.pk]["label"] == "" and clips[orphan.pk]["orphan"] is True
    assert clips[stale_clip.pk]["label"] == "outro" and clips[stale_clip.pk]["orphan"] is True
    preview = staff.get("/api/admin/audio/cleanup/").json()
    assert preview == {"count": 2, "ids": sorted([orphan.pk, stale_clip.pk])}
    orphan_file = media_root / str(orphan.file.name)
    assert orphan_file.exists()
    assert staff.post("/api/admin/audio/cleanup/").json() == {"deleted": 2}
    assert not orphan_file.exists()
    assert list(models.AudioClip.objects.values_list("id", flat=True)) == [used.pk]


def test_patch_without_text_keeps_text(person: models.Person, staff: APIClient) -> None:
    st = SpeechTextFactory(text="Bleibt.")
    fresh = staff.get(f"{BASE}{st.pk}/").json()["updated_at"]
    resp = staff.patch(f"{BASE}{st.pk}/", {"expected_updated_at": fresh}, format="json")
    assert resp.status_code == 200 and resp.json()["text"] == "Bleibt."
