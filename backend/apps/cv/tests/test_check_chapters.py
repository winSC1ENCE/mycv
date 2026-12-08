"""Tests for the ``check_chapters`` management command."""

from __future__ import annotations

import json
from io import StringIO
from typing import Any

import pytest
from django.apps import apps
from django.core.management import call_command

from apps.cv import chapters, models
from apps.cv.management.commands.check_chapters import Check, run_checks
from apps.cv.tests import factories

pytestmark = pytest.mark.django_db


def _run(*args: str) -> tuple[int, str]:
    out = StringIO()
    code = 0
    try:
        call_command("check_chapters", *args, stdout=out)
    except SystemExit as exc:
        code = int(exc.code or 0)
    return code, out.getvalue()


def _failed(name_part: str) -> list[Check]:
    return [c for c in run_checks() if not c.ok and name_part in c.name]


def _legacy_set() -> models.Person:
    person = factories.PersonFactory()
    exp = factories.ExperienceFactory(person=person, media=factories.MediaAssetFactory())
    factories.EducationFactory(person=person, media=factories.MediaAssetFactory())
    factories.TimelineEntryFactory(person=person)
    project = factories.ProjectFactory(person=person)
    project.media.add(factories.MediaAssetFactory())
    factories.CertificateFactory(person=person, experience=exp)
    return person


def test_ok_after_seed_and_adopt() -> None:
    call_command("load_cv_seed")
    chapters.adopt_legacy(apps)
    code, out = _run()
    assert code == 0
    assert out.rstrip().endswith("OK")
    assert "DEVIATION" not in out


def test_empty_database_is_ok() -> None:
    assert _run()[0] == 0


def test_not_adopted_reports_deviation() -> None:
    _legacy_set()
    code, out = _run()
    assert code == 1
    assert "DEVIATION" in out
    assert _failed("work: chapters") and _failed("work: legacy_id missing")
    assert _failed("certificates with legacy link")


def test_orphaned_legacy_id() -> None:
    person = _legacy_set()
    chapters.adopt_legacy(apps, extras={})
    models.Experience.objects.filter(person=person).delete()
    assert _failed("work: legacy_id orphaned")


def test_missing_chapter_start_and_slug() -> None:
    person = _legacy_set()
    chapters.adopt_legacy(apps, extras={})
    models.Project.objects.filter(person=person).update(slug="")
    assert _failed("projects without slug")
    # The DB constraint forbids a start-less non-hobby chapter, so only the clean path runs here.
    assert not _failed("without start")


def test_chapter_media_without_file() -> None:
    person = _legacy_set()
    chapters.adopt_legacy(apps, extras={})
    assert not _failed("without file")
    asset = models.ChapterMedia.objects.filter(chapter__person=person).first()
    assert asset is not None
    asset.media.file.storage.delete(asset.media.file.name)
    assert _failed("without file")
    models.MediaAsset.objects.filter(pk=asset.media_id).update(file="")
    assert _failed("without file")


def test_media_link_missing() -> None:
    person = _legacy_set()
    chapters.adopt_legacy(apps, extras={})
    models.ChapterMedia.objects.filter(chapter__person=person, role="gallery").delete()
    assert _failed("media links: gallery")


def test_visibility_deviation() -> None:
    _legacy_set()
    chapters.adopt_legacy(apps, extras={})
    models.Chapter.objects.filter(kind="project").update(visibility="public")
    models.Chapter.objects.filter(kind="work").update(visibility="key")
    assert _failed("visibility project") and _failed("visibility work")


def test_json_output() -> None:
    _legacy_set()
    code, out = _run("--json")
    data: dict[str, Any] = json.loads(out)
    assert code == 1 and data["ok"] is False and data["adopted"] is None
    assert any(not c["ok"] for c in data["checks"])
    assert {"person", "name", "expected", "actual", "ok"} <= set(data["checks"][0])


def test_adopt_fixes_and_notes() -> None:
    _legacy_set()
    code, out = _run("--adopt")
    assert code == 0
    assert "--adopt" in out and out.rstrip().endswith("OK")
    assert models.Chapter.objects.filter(kind="work").count() == 1
    code, out = _run("--adopt", "--json")
    data = json.loads(out)
    assert code == 0 and data["ok"] is True and data["adopted"]["experience"] == 1


def test_read_only_without_adopt() -> None:
    _legacy_set()
    _run()
    assert models.Chapter.objects.count() == 0


def test_linked_certificate_is_fine() -> None:
    person = _legacy_set()
    chapters.adopt_legacy(apps, extras={})
    chapter = models.Chapter.objects.filter(person=person).first()
    factories.CertificateFactory(person=person, chapter=chapter)
    assert not _failed("certificates")


def test_certificate_of_foreign_chapter_deviates() -> None:
    person = _legacy_set()
    chapters.adopt_legacy(apps, extras={})
    other = factories.PersonFactory()
    foreign = models.Chapter.objects.create(
        person=other, kind="hobby", title="h", start=None, start_precision="year"
    )
    factories.CertificateFactory(person=person, chapter=foreign)
    assert _failed("another person")
