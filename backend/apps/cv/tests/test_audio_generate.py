"""Audio U5: plan, confirmation token, generation and the ElevenLabs client (always mocked)."""

from __future__ import annotations

import datetime as dt
import io
import json
import logging
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

import pytest
from django.contrib.auth import get_user_model
from django.core import signing
from django.utils import timezone
from rest_framework.test import APIClient

from apps.cv import models
from apps.cv.audio import elevenlabs, hashing, planning, state
from apps.cv.audio.constants import DEFAULT_VOICE_SETTINGS

from .factories import AudioClipFactory, ChapterFactory, PersonFactory, SpeechTextFactory

pytestmark = pytest.mark.django_db

PLAN = "/api/admin/audio/plan/"
GENERATE = "/api/admin/audio/generate/"
SECRET = "sk-test-not-a-real-key-123"
#: The real seam, captured before the autouse fixture replaces it.
REAL_URLOPEN = elevenlabs._urlopen


class FakeResponse:
    def __init__(self, body: bytes, content_type: str = "audio/mpeg") -> None:
        self.headers = {"Content-Type": content_type}
        self._body = body

    def __enter__(self) -> FakeResponse:
        return self

    def __exit__(self, *exc: object) -> None:
        return None

    def read(self, size: int = -1) -> bytes:
        return self._body if size < 0 else self._body[:size]


class FakeOpener:
    """Replaces ``elevenlabs._urlopen``; records every request, never touches the network."""

    def __init__(self, *answers: Any) -> None:
        self.answers = list(answers)
        self.requests: list[urllib.request.Request] = []

    def __call__(self, request: urllib.request.Request, timeout: float) -> Any:
        assert timeout == elevenlabs.TIMEOUT
        self.requests.append(request)
        answer = self.answers.pop(0) if self.answers else FakeResponse(b"ID3-mp3")
        if isinstance(answer, BaseException):
            raise answer
        return answer


@pytest.fixture(autouse=True)
def media_root(settings: Any, tmp_path: Path) -> Path:
    settings.MEDIA_ROOT = tmp_path
    return tmp_path


@pytest.fixture(autouse=True)
def no_network(monkeypatch: pytest.MonkeyPatch) -> FakeOpener:
    """Every test gets a fake opener and starts without a key."""
    opener = FakeOpener()
    monkeypatch.setattr(elevenlabs, "_urlopen", opener)
    monkeypatch.delenv(elevenlabs.API_KEY_ENV, raising=False)
    return opener


@pytest.fixture()
def person() -> models.Person:
    return PersonFactory(radio_voice_id="abc")


@pytest.fixture()
def staff() -> APIClient:
    client = APIClient()
    client.force_authenticate(
        get_user_model().objects.create_user("s", password="x", is_staff=True)
    )
    return client


@pytest.fixture()
def key(monkeypatch: pytest.MonkeyPatch) -> str:
    monkeypatch.setenv(elevenlabs.API_KEY_ENV, SECRET)
    return SECRET


def _approved(**kwargs: Any) -> models.SpeechText:
    st = SpeechTextFactory(status="approved", **kwargs)
    if st.chapter is not None:
        st.approved_source_hash = hashing.chapter_source_hash(st.chapter, st.lang)
        st.save()
    return st


# ---------------------------------------------------------------- plan


def test_plan_scope_costs_and_problems(
    person: models.Person, staff: APIClient, settings: Any
) -> None:
    work = ChapterFactory(person=person, kind="work")
    hobby = ChapterFactory(person=person, kind="hobby", start=None, title="Hobby")
    a = _approved(kind="chapter", chapter=work, key="", lang="de", text="a" * 100)
    _approved(kind="chapter", chapter=hobby, key="", lang="en", text="b" * 50)
    _approved(kind="station", key="role", lang="de", text="c" * 30)
    _approved(kind="intro", key="all", lang="de", text="c" * 30)  # same hash, generated once
    _approved(kind="outro", key="all", lang="de", text="")  # empty: never planned
    SpeechTextFactory(kind="station", key="stack", lang="de", text="draft")
    cached = _approved(kind="station", key="exp", lang="de", text="cached")
    AudioClipFactory(text_hash=state.current_hash(cached, person), speech_text=cached)

    plan = staff.get(PLAN).json()
    assert plan["count"] == 3 and plan["characters"] == 180 and plan["cached"] == 1
    assert plan["estimated_seconds"] == 12.0
    assert plan["price_per_1k_chars"] is None and plan["estimated_cost"] is None
    assert plan["currency"] == "USD"
    assert plan["ready"] is True and plan["problems"] == ["no_api_key"]
    assert plan["api_key_present"] is False
    assert plan["voice_id"] == "abc" and plan["model"] == "eleven_v3"
    assert plan["settings"] == DEFAULT_VOICE_SETTINGS
    first = plan["items"][0]
    assert first == {
        "speech_text_id": a.pk,
        "kind": "chapter",
        "chapter": work.pk,
        "key": "",
        "lang": "de",
        "label": f"chapter:{work.pk}",
        "characters": 100,
        "text_hash": state.current_hash(a, person),
    }

    settings.ELEVENLABS_PRICE_PER_1K_CHARS = 0.3
    settings.ELEVENLABS_PRICE_CURRENCY = "CHF"
    priced = staff.get(PLAN).json()
    assert priced["estimated_cost"] == 0.05 and priced["currency"] == "CHF"

    assert staff.get(PLAN, {"kind": "station"}).json()["count"] == 1
    assert staff.get(PLAN, {"chapter_kind": "hobby"}).json()["count"] == 1
    assert staff.get(PLAN, {"lang": "en"}).json()["count"] == 1
    person.radio_audio_langs = ["de"]
    person.save()
    assert staff.get(PLAN).json()["count"] == 2
    bad = staff.get(PLAN, {"kind": "x", "chapter_kind": "y", "lang": "fr"})
    assert bad.status_code == 400 and set(bad.json()) == {"kind", "chapter_kind", "lang"}


def test_plan_counts_audio_tags_as_billed_characters(
    person: models.Person, staff: APIClient, settings: Any
) -> None:
    """Tags are sent to ElevenLabs and billed: characters and cost include them."""
    text = "[thoughtful] Hallo. [short pause] Tschuess."
    st = _approved(kind="station", key="role", lang="de", text=text)
    settings.ELEVENLABS_PRICE_PER_1K_CHARS = 1000.0
    plan = staff.get(PLAN).json()
    assert plan["characters"] == len(text) == 43
    assert plan["items"][0]["characters"] == len(text)
    assert plan["estimated_cost"] == 43.0
    listed = staff.get(f"/api/admin/speech-texts/{st.pk}/").json()
    assert listed["characters"] == len(text)


def test_plan_not_ready_without_voice_or_items(
    person: models.Person, staff: APIClient, key: str
) -> None:
    empty = staff.get(PLAN).json()
    assert empty["ready"] is False and empty["problems"] == [] and empty["api_key_present"]
    _approved(text="Hallo.")
    person.radio_voice_id = ""
    person.save()
    plan = staff.get(PLAN).json()
    assert plan["ready"] is False and plan["problems"] == ["no_voice_id"]


def test_token_round_trip_and_rejections(person: models.Person) -> None:
    plan = planning.build_plan(person, planning.PlanScope(kind="station"))
    scope, hashes = planning.read_token(planning.make_token(plan))
    assert scope == planning.PlanScope(kind="station") and hashes == []
    for token in ("", "garbage", signing.dumps({"x": 1}, salt=planning.TOKEN_SALT)):
        with pytest.raises(planning.GenerateError) as err:
            planning.read_token(token)
        assert err.value.code == "invalid_token" and err.value.status == 400
        assert str(err.value) == "The plan token is invalid."


def test_token_expired(person: models.Person, monkeypatch: pytest.MonkeyPatch) -> None:
    token = planning.make_token(planning.build_plan(person, planning.PlanScope()))
    monkeypatch.setattr(planning, "PLAN_TOKEN_MAX_AGE", -1)
    with pytest.raises(planning.GenerateError, match="expired"):
        planning.read_token(token)


# ---------------------------------------------------------------- generate


def test_generate_invalid_token(person: models.Person, staff: APIClient, key: str) -> None:
    for body in ({}, {"token": "nope"}):
        resp = staff.post(GENERATE, body, format="json")
        assert resp.status_code == 400 and resp.json()["code"] == "invalid_token"
    assert staff.post(GENERATE, "[]", content_type="application/json").status_code == 400


def test_generate_409_without_key_is_a_dry_run(
    person: models.Person, staff: APIClient, no_network: FakeOpener
) -> None:
    _approved(text="Hallo.")
    token = staff.get(PLAN).json()["token"]
    resp = staff.post(GENERATE, {"token": token}, format="json")
    assert resp.status_code == 409
    assert resp.json() == {
        "code": "no_api_key",
        "detail": (
            "ELEVENLABS_API_KEY is not set on the server: dry run only, nothing was generated."
        ),
    }
    assert no_network.requests == [] and not models.AudioClip.objects.exists()


def test_generate_409_no_voice_and_plan_changed(
    person: models.Person, staff: APIClient, key: str, no_network: FakeOpener
) -> None:
    st = _approved(text="Hallo.")
    token = staff.get(PLAN).json()["token"]
    person.radio_voice_id = ""
    person.save()
    assert staff.post(GENERATE, {"token": token}, format="json").json()["code"] == "no_voice_id"
    person.radio_voice_id = "abc"
    person.save()
    st.text = "Anders."
    st.save()
    changed = staff.post(GENERATE, {"token": token}, format="json")
    assert changed.status_code == 409 and changed.json()["code"] == "plan_changed"
    assert no_network.requests == []


def test_generate_success_then_cache_hit(
    person: models.Person,
    staff: APIClient,
    key: str,
    no_network: FakeOpener,
    media_root: Path,
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.DEBUG)
    chapter = ChapterFactory(person=person)
    st = _approved(kind="chapter", chapter=chapter, key="", lang="de", text="Grüezi mitenand.")
    token = staff.get(PLAN).json()["token"]
    resp = staff.post(GENERATE, {"token": token}, format="json")
    assert resp.status_code == 200, resp.content
    clip = models.AudioClip.objects.get()
    digest = state.current_hash(st, person)
    assert resp.json() == {
        "generated": [
            {"speech_text_id": st.pk, "clip_id": clip.pk, "text_hash": digest, "characters": 16}
        ],
        "count": 1,
        "characters": 16,
        "remaining": 0,
    }
    assert (clip.text_hash, clip.text, clip.lang, clip.voice_id) == (digest, st.text, "de", "abc")
    assert clip.settings == DEFAULT_VOICE_SETTINGS and clip.characters == 16
    assert clip.file.name == f"audio/{digest}.mp3"
    assert (media_root / clip.file.name).read_bytes() == b"ID3-mp3"
    (request,) = no_network.requests
    assert request.full_url == (
        "https://api.elevenlabs.io/v1/text-to-speech/abc?output_format=mp3_44100_128"
    )
    assert request.get_method() == "POST"
    assert request.get_header("Xi-api-key") == SECRET
    assert request.get_header("Accept") == "audio/mpeg"
    assert request.get_header("Content-type") == "application/json"
    assert json.loads(request.data or b"") == {
        "text": "Grüezi mitenand.",
        "model_id": "eleven_v3",
        "voice_settings": DEFAULT_VOICE_SETTINGS,
    }
    assert staff.get(f"/api/admin/speech-texts/{st.pk}/").json()["state"] == "generated"

    # Unapprove and approve again with the same text: cached, no second provider call.
    staff.post(f"/api/admin/speech-texts/{st.pk}/unapprove/")
    staff.post(f"/api/admin/speech-texts/{st.pk}/approve/")
    plan = staff.get(PLAN).json()
    assert plan["count"] == 0 and plan["cached"] == 1
    again = staff.post(GENERATE, {"token": plan["token"]}, format="json")
    assert again.json() == {"generated": [], "count": 0, "characters": 0, "remaining": 0}
    assert len(no_network.requests) == 1
    # The key never shows up in any log record.
    assert SECRET not in caplog.text
    assert all(SECRET not in str(r.__dict__) for r in caplog.records)
    assert any(getattr(r, "text_hash", None) == digest for r in caplog.records)


def test_generate_reuses_existing_clip(
    person: models.Person, key: str, no_network: FakeOpener, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A clip that appeared after the plan was built is reused, not generated again."""
    st = _approved(text="Hallo.")
    plan = planning.build_plan(person, planning.PlanScope())
    existing = AudioClipFactory(text_hash=plan.hashes[0], speech_text=st, characters=6)
    monkeypatch.setattr(planning, "build_plan", lambda *_args: plan)
    result = planning.generate(person, planning.PlanScope(), plan.hashes)
    assert result["generated"][0]["clip_id"] == existing.pk
    assert no_network.requests == []


def test_generate_provider_error_keeps_done_clips(
    person: models.Person,
    staff: APIClient,
    key: str,
    no_network: FakeOpener,
    caplog: pytest.LogCaptureFixture,
) -> None:
    first = _approved(kind="station", key="role", text="Eins.")
    _approved(kind="station", key="stack", text="Zwei.")
    no_network.answers = [
        FakeResponse(b"ID3"),
        urllib.error.HTTPError(
            "https://api.elevenlabs.io", 401, "Unauthorized", {}, io.BytesIO(b"invalid api key")
        ),
    ]
    token = staff.get(PLAN).json()["token"]
    resp = staff.post(GENERATE, {"token": token}, format="json")
    assert resp.status_code == 502
    body = resp.json()
    assert body["code"] == "provider_error"
    assert body["detail"] == "ElevenLabs error 401: invalid api key"
    assert [g["speech_text_id"] for g in body["generated"]] == [first.pk]
    assert models.AudioClip.objects.count() == 1
    assert SECRET not in caplog.text and SECRET not in json.dumps(body)


def _lock_value(person: models.Person) -> Any:
    person.refresh_from_db(fields=["radio_audio_generating_since"])
    return person.radio_audio_generating_since


def test_generate_busy_while_another_run_holds_the_lock(
    person: models.Person, staff: APIClient, key: str, no_network: FakeOpener
) -> None:
    """Two tabs (or the CLI and the page) with the same or another token: one run only."""
    _approved(text="Hallo.")
    token = staff.get(PLAN).json()["token"]
    with planning.generation_lock(person):
        assert _lock_value(person) is not None
        resp = staff.post(GENERATE, {"token": token}, format="json")
        assert resp.status_code == 409
        assert resp.json() == {"code": "busy", "detail": planning.BUSY_DETAIL}
        assert no_network.requests == [] and not models.AudioClip.objects.exists()
    assert _lock_value(person) is None
    done = staff.post(GENERATE, {"token": token}, format="json")
    assert done.status_code == 200 and done.json()["count"] == 1
    assert _lock_value(person) is None
    # The same token again: the plan is used up, nothing is billed twice.
    reused = staff.post(GENERATE, {"token": token}, format="json")
    assert reused.status_code == 409 and reused.json()["code"] == "plan_changed"
    assert len(no_network.requests) == 1
    assert _lock_value(person) is None


def test_generation_lock_stale_takeover_and_release(person: models.Person) -> None:
    old = timezone.now() - dt.timedelta(seconds=planning.LOCK_STALE_SECONDS + 1)
    models.Person.objects.filter(pk=person.pk).update(radio_audio_generating_since=old)
    with planning.generation_lock(person) as refresh:
        taken = _lock_value(person)
        assert taken is not None and taken > old
        refresh()
        assert _lock_value(person) >= taken
        # Another run takes over (e.g. this one hangs): this run must not free its lock.
        newer = timezone.now() + dt.timedelta(seconds=5)
        models.Person.objects.filter(pk=person.pk).update(radio_audio_generating_since=newer)
        refresh()
    assert _lock_value(person) == newer


def test_generate_releases_lock_after_errors(
    person: models.Person, staff: APIClient, key: str, no_network: FakeOpener
) -> None:
    st = _approved(text="Hallo.")
    token = staff.get(PLAN).json()["token"]
    no_network.answers = [urllib.error.URLError("down")]
    assert staff.post(GENERATE, {"token": token}, format="json").status_code == 502
    assert _lock_value(person) is None
    st.text = "Anders."
    st.save()
    assert staff.post(GENERATE, {"token": token}, format="json").json()["code"] == "plan_changed"
    assert _lock_value(person) is None


def test_generate_api_stops_at_time_budget(
    person: models.Person,
    staff: APIClient,
    key: str,
    no_network: FakeOpener,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A long plan is split over several requests so none hits the worker timeout."""
    for index, station in enumerate(("role", "stack", "exp")):
        _approved(kind="station", key=station, text=f"Text {index}.")
    ticks = iter([0.0, 1.0, planning.API_TIME_BUDGET + 1])
    monkeypatch.setattr(planning, "monotonic", lambda: next(ticks))
    token = staff.get(PLAN).json()["token"]
    resp = staff.post(GENERATE, {"token": token}, format="json")
    assert resp.status_code == 200
    body = resp.json()
    assert (body["count"], body["remaining"]) == (2, 1)
    assert len(no_network.requests) == 2 and models.AudioClip.objects.count() == 2
    rest = staff.get(PLAN).json()
    assert rest["count"] == 1


def test_generate_without_budget_runs_the_whole_plan(
    person: models.Person, key: str, no_network: FakeOpener, monkeypatch: pytest.MonkeyPatch
) -> None:
    for station in ("role", "stack"):
        _approved(kind="station", key=station, text=f"Text {station}.")
    monkeypatch.setattr(planning, "monotonic", lambda: 1e9)
    plan = planning.build_plan(person, planning.PlanScope())
    result = planning.generate(person, planning.PlanScope(), plan.hashes)
    assert (result["count"], result["remaining"]) == (2, 0)


def test_generate_keeps_clip_stored_meanwhile_and_drops_own_file(
    person: models.Person,
    key: str,
    media_root: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """If the same hash is stored while the provider answers, no 500 and no stray file."""
    st = _approved(text="Hallo.")
    plan = planning.build_plan(person, planning.PlanScope())
    digest = plan.hashes[0]
    other: list[models.AudioClip] = []

    def racing(*_args: Any, **_kwargs: Any) -> bytes:
        other.append(AudioClipFactory(text_hash=digest, speech_text=st, file__data=b"first"))
        return b"second"

    monkeypatch.setattr(elevenlabs, "synthesize", racing)
    result = planning.generate(person, planning.PlanScope(), plan.hashes)
    assert result["generated"][0]["clip_id"] == other[0].pk
    assert models.AudioClip.objects.count() == 1
    files = sorted(p.name for p in (media_root / "audio").iterdir())
    assert files == [Path(other[0].file.name).name]


# ---------------------------------------------------------------- client


def test_client_requires_key(no_network: FakeOpener) -> None:
    assert elevenlabs.api_key_present() is False
    with pytest.raises(elevenlabs.MissingApiKey) as err:
        elevenlabs.synthesize("x", voice_id="v", model="m", settings={})
    assert err.value.status == 0 and "ELEVENLABS_API_KEY" in str(err.value)
    assert no_network.requests == []


@pytest.mark.parametrize(
    ("answer", "message"),
    [
        (FakeResponse(b""), "Empty response."),
        (FakeResponse(b"{}", "application/json"), "Unexpected content type"),
        (FakeResponse(b"x" * (elevenlabs.MAX_BYTES + 1)), "larger than 20 MB"),
        (urllib.error.URLError("no route"), "URLError"),
        (TimeoutError(), "TimeoutError"),
    ],
)
def test_client_rejects_bad_answers(
    key: str, no_network: FakeOpener, answer: Any, message: str
) -> None:
    no_network.answers = [answer]
    with pytest.raises(elevenlabs.ElevenLabsError, match=message) as err:
        elevenlabs.synthesize("x", voice_id="v", model="m", settings={})
    assert SECRET not in str(err.value)


def test_client_refuses_non_https_base(key: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(elevenlabs, "API_BASE", "http://api.elevenlabs.io")
    with pytest.raises(elevenlabs.ElevenLabsError, match="non-HTTPS"):
        elevenlabs.synthesize("x", voice_id="v", model="m", settings={})


def test_real_urlopen_is_only_a_thin_wrapper(monkeypatch: pytest.MonkeyPatch) -> None:
    """The original seam delegates to urllib (checked with a stub, no network)."""
    seen: dict[str, Any] = {}

    def fake(request: Any, timeout: float) -> str:
        seen.update(request=request, timeout=timeout)
        return "response"

    monkeypatch.setattr(urllib.request, "urlopen", fake)
    request = urllib.request.Request("https://api.elevenlabs.io/")
    assert REAL_URLOPEN(request, 5) == "response"
    assert seen == {"request": request, "timeout": 5}


def test_plan_skips_stale_chapter_texts(person: models.Person) -> None:
    chapter = ChapterFactory(person=person)
    _approved(kind="chapter", chapter=chapter, key="", text="Kapitel.")
    chapter.summary_de = "geaendert"
    chapter.save()
    plan = planning.build_plan(person, planning.PlanScope())
    assert plan.items == [] and plan.cached == 0
