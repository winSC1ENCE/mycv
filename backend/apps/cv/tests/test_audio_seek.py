"""Clip length, generation of one entry and the audio match of a speech text (U5)."""

from __future__ import annotations

import importlib
from pathlib import Path
from typing import Any

import pytest
from django.apps import apps as django_apps
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from apps.cv import models
from apps.cv.audio import elevenlabs, hashing, planning, state
from apps.cv.audio.constants import DEFAULT_VOICE_SETTINGS, clip_duration_ms

from .factories import AudioClipFactory, PersonFactory, SpeechTextFactory

pytestmark = pytest.mark.django_db

PLAN = "/api/admin/audio/plan/"
GENERATE = "/api/admin/audio/generate/"
TEXTS = "/api/admin/speech-texts/"
#: 16000 bytes at 128 kbit/s are exactly one second.
ONE_SECOND = b"\x00" * 16000


@pytest.fixture(autouse=True)
def media_root(settings: Any, tmp_path: Path) -> Path:
    settings.MEDIA_ROOT = tmp_path
    return tmp_path


@pytest.fixture()
def person() -> models.Person:
    return PersonFactory(
        radio_voice_id="abc",
        radio_audio_show_enabled=True,
        radio_audio_timetravel_enabled=True,
    )


@pytest.fixture()
def staff() -> APIClient:
    client = APIClient()
    client.force_authenticate(
        get_user_model().objects.create_user("s", password="x", is_staff=True)
    )
    return client


@pytest.fixture()
def synth(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    """Key set; every synthesis returns one second of audio and records its text."""
    calls: list[str] = []

    def fake(text: str, **_kwargs: Any) -> bytes:
        calls.append(text)
        return ONE_SECOND

    monkeypatch.setenv(elevenlabs.API_KEY_ENV, "sk-test")
    monkeypatch.setattr(elevenlabs, "synthesize", fake)
    return calls


def _approved(**kwargs: Any) -> models.SpeechText:
    st = SpeechTextFactory(status="approved", **kwargs)
    if st.chapter is not None:
        st.approved_source_hash = hashing.chapter_source_hash(st.chapter, st.lang)
        st.save()
    return st


# ---------------------------------------------------------------- clip length


@pytest.mark.parametrize(("size", "ms"), [(0, 0), (16, 1), (16000, 1000), (24016, 1501)])
def test_clip_duration_ms(size: int, ms: int) -> None:
    assert clip_duration_ms(size) == ms


def test_generate_stores_the_clip_length(
    person: models.Person, staff: APIClient, synth: list[str]
) -> None:
    _approved(kind="station", key="role", lang="de", text="Hallo.")
    token = staff.get(PLAN).json()["token"]
    assert staff.post(GENERATE, {"token": token}, format="json").status_code == 200
    assert models.AudioClip.objects.get().duration_ms == 1000


def test_migration_fills_missing_lengths(media_root: Path) -> None:
    known = AudioClipFactory(duration_ms=5, file__data=ONE_SECOND)
    missing = AudioClipFactory(duration_ms=None, file__data=ONE_SECOND)
    gone = AudioClipFactory(duration_ms=None)
    (media_root / gone.file.name).unlink()
    module = importlib.import_module("apps.cv.migrations.0040_audio_clip_duration")
    module.fill_durations(django_apps, None)
    known.refresh_from_db()
    missing.refresh_from_db()
    gone.refresh_from_db()
    assert (known.duration_ms, missing.duration_ms, gone.duration_ms) == (5, 1000, None)


def test_public_payload_carries_known_lengths(person: models.Person) -> None:
    for key, duration in (("role", 4321), ("stack", None)):
        st = _approved(kind="station", key=key, lang="de")
        AudioClipFactory(
            text_hash=state.current_hash(st, person),
            speech_text=st,
            text=st.text,
            duration_ms=duration,
        )
    audio = APIClient().get("/api/cv/").json()["audio"]
    role_url = audio["stations"]["role"]["de"]
    assert audio["durations"] == {role_url: 4321}


# ---------------------------------------------------------------- one entry


def test_plan_and_generate_one_speech_text(
    person: models.Person, staff: APIClient, synth: list[str]
) -> None:
    one = _approved(kind="station", key="role", lang="de", text="Eins.")
    _approved(kind="station", key="stack", lang="de", text="Zwei.")
    plan = staff.get(PLAN, {"speech_text": one.pk}).json()
    assert [item["speech_text_id"] for item in plan["items"]] == [one.pk]
    assert plan["characters"] == 5
    result = staff.post(GENERATE, {"token": plan["token"]}, format="json").json()
    assert result["count"] == 1 and synth == ["Eins."]
    assert staff.get(PLAN).json()["count"] == 1  # the other text is still open


def test_plan_of_a_draft_entry_is_empty(person: models.Person, staff: APIClient) -> None:
    draft = SpeechTextFactory(kind="station", key="role", lang="de")
    plan = staff.get(PLAN, {"speech_text": draft.pk}).json()
    assert plan["count"] == 0 and plan["ready"] is False


@pytest.mark.parametrize("value", ["abc", "0", "-3"])
def test_plan_rejects_a_bad_speech_text_id(
    person: models.Person, staff: APIClient, value: str
) -> None:
    resp = staff.get(PLAN, {"speech_text": value})
    assert resp.status_code == 400
    assert "speech_text" in resp.json()


def test_scope_errors_reject_bool_and_accept_ids() -> None:
    assert "speech_text" in planning.scope_errors(planning.PlanScope(speech_text=True))
    assert planning.scope_errors(planning.PlanScope(speech_text=7)) == {}


def test_token_without_speech_text_still_reads() -> None:
    """Tokens signed before the field existed (no ``speech_text`` key) stay valid."""
    from django.core import signing

    token = signing.dumps(
        {"scope": {"kind": None, "chapter_kind": None, "lang": "de"}, "hashes": []},
        salt=planning.TOKEN_SALT,
    )
    scope, hashes = planning.read_token(token)
    assert scope == planning.PlanScope(lang="de") and hashes == []


# ---------------------------------------------------------------- audio match


def test_audio_match_none_current_and_outdated(
    person: models.Person, staff: APIClient, synth: list[str]
) -> None:
    st = _approved(kind="station", key="role", lang="de", text="Alt.")
    assert staff.get(f"{TEXTS}{st.pk}/").json()["audio"] == {"match": "none", "differs": []}

    token = staff.get(PLAN, {"speech_text": st.pk}).json()["token"]
    staff.post(GENERATE, {"token": token}, format="json")
    assert staff.get(f"{TEXTS}{st.pk}/").json()["audio"] == {"match": "current", "differs": []}

    staff.patch(f"{TEXTS}{st.pk}/", {"text": "Neu."}, format="json")
    assert staff.get(f"{TEXTS}{st.pk}/").json()["audio"] == {
        "match": "outdated",
        "differs": ["text"],
    }

    person.radio_voice_id = "other"
    person.radio_audio_model = "eleven_v4"
    person.save()
    listed = {row["id"]: row for row in staff.get(TEXTS).json()}
    assert listed[st.pk]["audio"] == {"match": "outdated", "differs": ["text", "voice", "model"]}


def test_audio_match_settings_and_newest_clip(person: models.Person) -> None:
    st = _approved(kind="station", key="role", lang="de", text="Gleich.")
    AudioClipFactory(speech_text=st, text="Viel älter.", voice_id="abc", model="eleven_v3")
    newest = AudioClipFactory(
        speech_text=st,
        text="Gleich.",
        voice_id="abc",
        model=person.radio_audio_model,
        settings={"stability": 1.0},
    )
    latest = state.latest_clips([st])
    assert latest == {st.pk: newest}
    assert state.audio_match(st, person, None, newest) == {
        "match": "outdated",
        "differs": ["settings"],
    }
    same = AudioClipFactory(
        speech_text=st,
        text="Gleich.",
        voice_id="abc",
        model=person.radio_audio_model,
        settings=dict(DEFAULT_VOICE_SETTINGS),
    )
    assert state.audio_match(st, person, None, same) == {"match": "outdated", "differs": []}
    assert state.latest_clips([]) == {}
