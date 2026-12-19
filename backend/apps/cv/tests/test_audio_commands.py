"""Audio U5: management commands speech_texts_export, speech_texts_import, audio_generate."""

from __future__ import annotations

import io
import json
from pathlib import Path
from typing import Any

import pytest
from django.core.management import CommandError, call_command

from apps.cv import models
from apps.cv.audio import elevenlabs

from .factories import (
    ChapterFactory,
    PersonFactory,
    SocialLinkFactory,
    SpeechTextFactory,
    TechnologyFactory,
)

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def media_root(settings: Any, tmp_path: Path) -> Path:
    settings.MEDIA_ROOT = tmp_path
    return tmp_path


@pytest.fixture(autouse=True)
def no_network(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    calls: list[str] = []

    class Response:
        headers = {"Content-Type": "audio/mpeg"}

        def __enter__(self) -> Response:
            return self

        def __exit__(self, *exc: object) -> None:
            return None

        def read(self, size: int) -> bytes:
            return b"ID3"

    def fake(request: Any, timeout: float) -> Response:
        calls.append(request.full_url)
        return Response()

    monkeypatch.setattr(elevenlabs, "_urlopen", fake)
    monkeypatch.delenv(elevenlabs.API_KEY_ENV, raising=False)
    return calls


def _run(*args: str) -> str:
    out = io.StringIO()
    call_command(*args, stdout=out)
    return out.getvalue()


def _write(tmp_path: Path, data: Any, name: str = "texts.json") -> str:
    path = tmp_path / name
    path.write_text(json.dumps(data), encoding="utf-8")
    return str(path)


# ---------------------------------------------------------------- export


def test_export_without_private_person_data(tmp_path: Path) -> None:
    person = PersonFactory(
        phone="+41 79 000 00 00",
        address="Secret street 1",
        zivilstand="married",
        public_email="hello@example.com",
        radio_summary="Summary",
    )
    tech = TechnologyFactory(name="Python", show_in_radio=True, level=5)
    TechnologyFactory(name="Hidden", show_in_radio=False)
    work = ChapterFactory(person=person, kind="work", visibility="private")
    work.technologies.add(tech)
    edu = ChapterFactory(person=person, kind="education", title="BSc")
    SocialLinkFactory(person=person, label="GH")
    models.Language.objects.create(name="German", code="DE", cefr="C2")
    SpeechTextFactory(kind="chapter", chapter=work, key="", lang="en", text="Hi.")

    data = json.loads(_run("speech_texts_export"))
    assert data["version"] == 1
    flat = json.dumps(data)
    for private in (person.email, "+41 79", "Secret street", "married", "date_of_birth"):
        assert private not in flat
    chapter = next(c for c in data["chapters"] if c["id"] == work.pk)
    assert chapter["visibility"] == "private" and chapter["technologies"] == ["Python"]
    assert chapter["start"] == "2023-01-01" and chapter["end"] is None
    stations = data["stations"]
    assert stations["role"]["full_name"] == person.full_name
    assert stations["role"]["radio_summary"] == "Summary"
    assert stations["stack"] == [{"name": "Python", "level": 5, "category": "Language"}]
    assert stations["exp"] == [work.pk] and stations["edu"] == [edu.pk]
    assert stations["lang"] == [{"code": "DE", "name": "German", "name_de": "", "cefr": "C2"}]
    assert stations["contact"]["public_email"] == "hello@example.com"
    assert stations["contact"]["links"][0]["label"] == "GH"
    assert data["texts"] == [
        {"kind": "chapter", "chapter": work.pk, "key": "", "lang": "en", "text": "Hi."}
    ]
    target = tmp_path / "export.json"
    assert "Wrote" in _run("speech_texts_export", "--output", str(target))
    assert json.loads(target.read_text(encoding="utf-8")) == data


def test_export_without_person() -> None:
    with pytest.raises(CommandError, match="No Person"):
        _run("speech_texts_export")


# ---------------------------------------------------------------- import


def test_import_is_idempotent_and_respects_approval(tmp_path: Path) -> None:
    chapter = ChapterFactory()
    approved = SpeechTextFactory(kind="station", key="stack", lang="de", text="Alt.")
    approved.status = "approved"
    approved.save()
    SpeechTextFactory(kind="station", key="exp", lang="de", text="Entwurf.")
    data = {
        "texts": [
            {"kind": "chapter", "chapter": chapter.pk, "key": "", "lang": "de", "text": " Neu. "},
            {"kind": "station", "chapter": None, "key": "role", "lang": "en", "text": "Role."},
            {"kind": "outro", "key": "all", "lang": "de", "text": "Tschuess."},
            {"kind": "station", "key": "stack", "lang": "de", "text": "Neu."},
            {"kind": "station", "key": "exp", "lang": "de", "text": "Geaendert."},
        ]
    }
    path = _write(tmp_path, data)
    dry = _run("speech_texts_import", path, "--dry-run")
    assert dry.strip() == "dry run: created=3 updated=1 unchanged=0 skipped=1"
    assert models.SpeechText.objects.count() == 2
    first = _run("speech_texts_import", path)
    assert first.strip() == "created=3 updated=1 unchanged=0 skipped=1"
    assert models.SpeechText.objects.get(chapter=chapter).text == "Neu."
    assert models.SpeechText.objects.get(key="exp").text == "Geaendert."
    second = _run("speech_texts_import", path)
    assert second.strip() == "created=0 updated=0 unchanged=4 skipped=1"
    assert models.SpeechText.objects.count() == 5
    forced = _run("speech_texts_import", path, "--force")
    assert forced.strip() == "created=0 updated=1 unchanged=4 skipped=0"
    approved.refresh_from_db()
    assert (approved.text, approved.status, approved.approved_at) == ("Neu.", "draft", None)


@pytest.mark.parametrize(
    ("data", "message"),
    [
        ([], "texts"),
        ({"texts": {}}, "texts"),
        ({"texts": ["x"]}, "expected an object"),
        ({"texts": [{"kind": "station", "key": "role", "lang": "de", "text": 1}]}, "strings"),
        (
            {
                "texts": [
                    {"kind": "station", "key": "role", "lang": "de", "text": "x", "chapter": True}
                ]
            },
            "strings",
        ),
        ({"texts": [{"kind": "station", "key": "nope", "lang": "de", "text": "x"}]}, "key"),
        ({"texts": [{"kind": "chapter", "chapter": 999999, "lang": "de", "text": "x"}]}, "Unknown"),
        ({"texts": [{"kind": "outro", "key": "all", "lang": "de", "text": "x" * 2001}]}, "Longer"),
        (
            {
                "texts": [
                    {"kind": "outro", "key": "all", "lang": "de", "text": "a"},
                    {"kind": "outro", "key": "all", "lang": "de", "text": "b"},
                ]
            },
            "duplicate",
        ),
    ],
)
def test_import_rejects_invalid_atomically(tmp_path: Path, data: Any, message: str) -> None:
    good = {"kind": "intro", "key": "all", "lang": "en", "text": "Saved?"}
    if isinstance(data, dict) and isinstance(data.get("texts"), list):
        data = {"texts": [good, *data["texts"]]}
    with pytest.raises(CommandError, match=message):
        _run("speech_texts_import", _write(tmp_path, data))
    assert not models.SpeechText.objects.exists()


def test_import_unreadable_file(tmp_path: Path) -> None:
    with pytest.raises(CommandError, match="Cannot read"):
        _run("speech_texts_import", str(tmp_path / "missing.json"))
    broken = tmp_path / "broken.json"
    broken.write_text("{", encoding="utf-8")
    with pytest.raises(CommandError, match="Cannot read"):
        _run("speech_texts_import", str(broken))


# ---------------------------------------------------------------- generate


def test_audio_generate_dry_run_and_yes(
    monkeypatch: pytest.MonkeyPatch, no_network: list[str], settings: Any
) -> None:
    PersonFactory(radio_voice_id="abc")
    st = SpeechTextFactory(kind="station", key="role", lang="de", text="Hallo zusammen.")
    st.status = "approved"
    st.save()
    dry = _run("audio_generate")
    assert "clips=1 characters=15 seconds=1.0 cached=0 cost=no price set" in dry
    assert "station:role de 15 chars" in dry and "Dry run" in dry
    with pytest.raises(CommandError, match="no_api_key"):
        _run("audio_generate", "--yes")
    assert no_network == []
    monkeypatch.setenv(elevenlabs.API_KEY_ENV, "sk-test")
    settings.ELEVENLABS_PRICE_PER_1K_CHARS = 0.3
    done = _run("audio_generate", "--yes", "--kind", "station", "--lang", "de")
    assert "cost=0.00 USD" in done and "generated=1 characters=15" in done
    assert len(no_network) == 1
    assert "clips=0" in _run("audio_generate", "--chapter-kind", "work")


def test_audio_generate_errors() -> None:
    with pytest.raises(CommandError, match="No Person"):
        _run("audio_generate")
    PersonFactory()
    with pytest.raises(CommandError, match="kind"):
        _run("audio_generate", "--kind", "bogus")
