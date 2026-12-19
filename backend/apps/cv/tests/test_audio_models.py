"""Audio U5: models, constraints, hashes, derived state, rules, repetition check."""

from __future__ import annotations

import datetime as dt
import importlib
from pathlib import Path
from typing import Any

import pytest
from django.apps import apps as django_apps
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction

from apps.cv import models
from apps.cv.audio import constants, hashing, repetition, rules, state

from .factories import AudioClipFactory, ChapterFactory, PersonFactory, SpeechTextFactory

pytestmark = pytest.mark.django_db

SETTINGS = constants.DEFAULT_VOICE_SETTINGS


@pytest.fixture(autouse=True)
def media_root(settings: Any, tmp_path: Path) -> Path:
    settings.MEDIA_ROOT = tmp_path
    return tmp_path


@pytest.fixture()
def person() -> models.Person:
    return PersonFactory(
        radio_audio_show_enabled=True, radio_audio_timetravel_enabled=True, radio_voice_id="abc"
    )


def _clip_for(st: models.SpeechText, person: models.Person) -> models.AudioClip:
    return AudioClipFactory(text_hash=state.current_hash(st, person), speech_text=st, text=st.text)


# ---------------------------------------------------------------- person fields


def test_person_audio_defaults() -> None:
    person = PersonFactory()
    assert person.radio_audio_show_enabled is False
    assert person.radio_audio_timetravel_enabled is False
    assert person.radio_voice_id == ""
    assert person.radio_audio_model == "eleven_v3"
    assert person.radio_audio_langs == ["de", "en"]
    assert models.default_audio_langs() is not models.default_audio_langs()


@pytest.mark.parametrize(
    "value",
    ["de", ["de", 1], ["fr"], ["de", "de"], ["en", "de"]],
)
def test_validate_audio_langs_rejects(value: Any) -> None:
    with pytest.raises(ValidationError):
        models.validate_audio_langs(value)


@pytest.mark.parametrize("value", [[], ["de"], ["en"], ["de", "en"]])
def test_validate_audio_langs_accepts(value: list[str]) -> None:
    models.validate_audio_langs(value)


def test_person_voice_and_model_regex() -> None:
    person = PersonFactory.build(radio_voice_id="bad id!", radio_audio_model="Bad-Model")
    with pytest.raises(ValidationError) as err:
        person.full_clean(exclude=["slug", "photo", "photo_funny"])
    assert {"radio_voice_id", "radio_audio_model"} <= set(err.value.message_dict)


# ---------------------------------------------------------------- SpeechText / AudioClip


def test_speech_text_str_label_and_ordering() -> None:
    chapter = ChapterFactory()
    chap = SpeechTextFactory(kind="chapter", chapter=chapter, key="", lang="en")
    station = SpeechTextFactory(kind="station", key="stack")
    intro = SpeechTextFactory(kind="intro", key="work", lang="en")
    outro = SpeechTextFactory(kind="outro", key="all")
    assert str(chap) == f"chapter {chapter.pk} en"
    assert str(station) == "station stack de"
    assert chap.label == f"chapter:{chapter.pk}"
    assert station.label == "station:stack"
    assert intro.label == "intro:work"
    assert outro.label == "outro"
    kinds = [st.kind for st in models.SpeechText.objects.all()]
    assert kinds == ["chapter", "intro", "outro", "station"]


def test_speech_text_clean() -> None:
    chapter = ChapterFactory()
    models.SpeechText(kind="chapter", chapter=chapter, key="", lang="de").clean()
    with pytest.raises(ValidationError) as err:
        models.SpeechText(kind="station", chapter=chapter, key="nope", lang="de").clean()
    assert set(err.value.message_dict) == {"chapter", "key"}


def test_speech_text_unique_constraints() -> None:
    chapter = ChapterFactory()
    SpeechTextFactory(kind="chapter", chapter=chapter, key="", lang="de")
    SpeechTextFactory(kind="chapter", chapter=chapter, key="", lang="en")
    with pytest.raises(IntegrityError), transaction.atomic():
        SpeechTextFactory(kind="chapter", chapter=chapter, key="", lang="de")
    SpeechTextFactory(kind="station", key="role", lang="de")
    SpeechTextFactory(kind="station", key="role", lang="en")
    with pytest.raises(IntegrityError), transaction.atomic():
        SpeechTextFactory(kind="station", key="role", lang="de")


def test_chapter_delete_cascades_text_and_orphans_clip(person: models.Person) -> None:
    chapter = ChapterFactory(person=person)
    st = SpeechTextFactory(kind="chapter", chapter=chapter, key="")
    clip = _clip_for(st, person)
    chapter.delete()
    assert not models.SpeechText.objects.exists()
    clip.refresh_from_db()
    assert clip.speech_text is None
    assert clip.text_hash not in state.used_hashes(person)


def test_audio_clip_file_path_str_and_delete(media_root: Path) -> None:
    clip = AudioClipFactory(text_hash="f" * 64)
    assert clip.file.name == f"audio/{'f' * 64}.mp3"
    assert str(clip) == f"clip {'f' * 12} de"
    path = media_root / clip.file.name
    assert path.exists()
    clip.delete()
    assert not path.exists()
    assert not models.AudioClip.objects.exists()
    empty = AudioClipFactory(file="")
    empty.delete()


# ---------------------------------------------------------------- hashes


def test_text_hash_fixed_value() -> None:
    digest = hashing.text_hash("Grüezi.", "abc", "eleven_multilingual_v2", SETTINGS)
    assert digest == "e1ab22baa9c09cbd66e27d2f43a1f3734d5068e84a0519e63bdfd18453cf39ec"
    assert hashing.text_hash("Grüezi. ", "abc", "eleven_multilingual_v2", SETTINGS) != digest
    assert hashing.text_hash("Grüezi.", "xyz", "eleven_multilingual_v2", SETTINGS) != digest
    assert (
        hashing.text_hash("Grüezi.", "abc", "eleven_multilingual_v2", SETTINGS, "mp3_22050_32")
        != digest
    )
    assert hashing.canonical({"b": 1, "a": "ü"}) == '{"a":"ü","b":1}'.encode()


def test_chapter_source_hash_fixed_values_per_language() -> None:
    chapter = ChapterFactory(
        title="Engineer", title_de="Ingenieur", summary="S", start=dt.date(2023, 1, 1)
    )
    assert hashing.chapter_source_hash(chapter, "de") == (
        "db902e20a98b21bee5ff5471a398cbaf861b27bd4ea736c3735295d8110af638"
    )
    assert hashing.chapter_source_hash(chapter, "en") == (
        "6ad62935131ca6b485256b331d6aff6cae21d03152dd63cc062b4c3123b7844b"
    )


# ---------------------------------------------------------------- state


def test_state_four_cases_and_free_reapproval(person: models.Person) -> None:
    chapter = ChapterFactory(person=person, title_de="Ingenieur")
    st = SpeechTextFactory(kind="chapter", chapter=chapter, key="", text="Ein Text.")
    assert state.speech_state(st, person, set()) == state.DRAFT
    st.status = "approved"
    st.approved_source_hash = hashing.chapter_source_hash(chapter, "de")
    st.save()
    assert state.speech_state(st, person, set()) == state.APPROVED
    clip = _clip_for(st, person)
    clips = state.clips_for([st], person)
    assert clips == {clip.text_hash: clip}
    assert state.speech_state(st, person, clips) == state.GENERATED
    chapter.title_de = "Neuer Titel"
    chapter.save()
    st.refresh_from_db()
    assert state.speech_state(st, person, clips) == state.STALE
    # Approving again with the same text costs nothing: the clip is still cached.
    st.approved_source_hash = hashing.chapter_source_hash(chapter, "de")
    st.save()
    assert state.speech_state(st, person, state.clips_for([st], person)) == state.GENERATED
    # The English title is no source of the German text.
    chapter.title = "Other"
    chapter.save()
    st.refresh_from_db()
    assert not state.is_stale(st)


def test_state_voice_change_and_helpers(person: models.Person) -> None:
    st = SpeechTextFactory(status="approved")
    _clip_for(st, person)
    assert state.speech_state(st, person, state.clips_for([st], person)) == state.GENERATED
    person.radio_voice_id = "other"
    assert state.speech_state(st, person, state.clips_for([st], person)) == state.APPROVED
    assert state.clips_for([], person) == {}
    assert state.used_hashes(None) == set()
    assert not state.is_stale(st)


def test_primary_person() -> None:
    assert state.primary_person(published_only=False) is None
    hidden = PersonFactory(is_published=False, order=0)
    shown = PersonFactory(order=1)
    assert state.primary_person(published_only=False) == hidden
    assert state.primary_person(published_only=True) == shown


# ---------------------------------------------------------------- rules, constants


@pytest.mark.parametrize(
    ("kind", "has_chapter", "key", "lang", "fields"),
    [
        ("chapter", True, "", "de", set()),
        ("chapter", False, "", "de", {"chapter"}),
        ("chapter", True, "role", "de", {"key"}),
        ("station", False, "role", "en", set()),
        ("station", True, "role", "de", {"chapter"}),
        ("station", False, "", "de", {"key"}),
        ("intro", False, "milestone", "de", set()),
        ("intro", False, "role", "de", {"key"}),
        ("outro", False, "all", "de", set()),
        ("outro", False, "x", "fr", {"key", "lang"}),
        ("bogus", False, "", "de", {"kind"}),
    ],
)
def test_target_rules(kind: str, has_chapter: bool, key: str, lang: str, fields: set[str]) -> None:
    assert set(rules.target_errors(kind, has_chapter, key, lang)) == fields


def test_estimated_seconds() -> None:
    assert constants.estimated_seconds(0) == 0.0
    assert constants.estimated_seconds(100) == 6.7


# ---------------------------------------------------------------- repetition


def test_repetition_opening_and_sequence() -> None:
    texts = [
        (3, "Er hat viel gelernt. Danach baute eine grosse Anlage."),
        (1, "Er hat viel gearbeitet! Er baute eine grosse Anlage in Bern."),
        (2, "Ganz anders. Zwei Worte."),
        (4, "   "),
    ]
    results = repetition.check(texts)
    assert [r["id"] for r in results] == [1, 3]
    first = results[0]["warnings"]
    assert first[0] == {"type": "opening", "phrase": "er hat viel", "other_ids": [3]}
    phrases = [(w["type"], w["phrase"]) for w in first]
    assert ("sequence", "baute eine grosse anlage") in phrases
    assert ("sequence", "er hat viel gearbeitet") not in phrases  # only in one text
    assert phrases == sorted(phrases)


def test_repetition_opening_not_repeated_as_sequence() -> None:
    results = repetition.check([(1, "Ich bin ein Berliner."), (2, "Ich bin ein Berliner.")])
    assert results[0]["warnings"] == [
        {"type": "opening", "phrase": "ich bin ein", "other_ids": [2]}
    ]


def test_repetition_ignores_short_sentences_and_caps_warnings() -> None:
    assert repetition.check([(1, "Ja nein."), (2, "Ja nein.")]) == []
    words = " ".join(f"w{i}" for i in range(40))
    results = repetition.check([(1, words), (2, words)])
    assert len(results[0]["warnings"]) == repetition.MAX_WARNINGS


def test_repetition_ignores_audio_tags() -> None:
    """Tags like ``[pause]`` are instructions, not words: no warning from tags alone."""
    tagged = [
        (1, "[thoughtful] [short pause] Bern war der Anfang."),
        (2, "[thoughtful] [short pause] Zuerich kam danach."),
        (3, "[pause]"),
    ]
    assert repetition.check(tagged) == []
    assert repetition.strip_tags("A [sighing] B [short pause].") == "A   B  ."
    # The opening is the first three spoken words, a tag in between does not split them.
    results = repetition.check(
        [
            (1, "[excited] Ich baute grosse Messplaetze."),
            (2, "Ich baute [chuckling] grosse Roboter."),
        ]
    )
    assert results == [
        {
            "id": 1,
            "warnings": [{"type": "opening", "phrase": "ich baute grosse", "other_ids": [2]}],
        },
        {
            "id": 2,
            "warnings": [{"type": "opening", "phrase": "ich baute grosse", "other_ids": [1]}],
        },
    ]


# ---------------------------------------------------------------- privacy migration


def test_privacy_migration_adds_audio_section_once() -> None:
    mod = importlib.import_module("apps.cv.migrations.0038_privacy_audio")
    section = models.PrivacySection.objects.get(key="audio")
    assert section.title_de == "Sprechspur" and "ElevenLabs" in section.body_de
    top = models.PrivacySection.objects.exclude(key="audio").order_by("-order").first()
    assert top is not None and section.order == top.order + 1
    mod.add_section(django_apps, None)
    assert models.PrivacySection.objects.filter(key="audio").count() == 1
    mod.remove_section(django_apps, None)
    assert not models.PrivacySection.objects.filter(key="audio").exists()
    # A section the migration did not add (or that was edited since) survives the reverse.
    models.PrivacySection.objects.create(key="audio", title="Own", body="Mine.", order=9)
    mod.add_section(django_apps, None)
    mod.remove_section(django_apps, None)
    assert models.PrivacySection.objects.get(key="audio").body == "Mine."
    models.PrivacySection.objects.all().delete()
    mod.add_section(django_apps, None)
    assert models.PrivacySection.objects.get(key="audio").order == 0
