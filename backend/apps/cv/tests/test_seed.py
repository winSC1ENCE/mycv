"""Tests for the ``load_cv_seed`` management command."""

from __future__ import annotations

import json
from io import StringIO
from pathlib import Path
from typing import Any

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError

from apps.cv import models

pytestmark = pytest.mark.django_db

PERSON = {
    "slug": "test-person",
    "first_name": "Test",
    "last_name": "Person",
    "title": "Engineer",
    "email": "t@example.com",
}


def _payload(**extra: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "person": PERSON,
        "social_links": [],
        "technologies": [{"slug": "python", "name": "Python", "category": "Language"}],
        "skill_categories": [],
        "chapters": [],
        "certificates": [],
    }
    return {**base, **extra}


def _load(tmp_path: Path, payload: dict[str, Any]) -> None:
    path = tmp_path / "seed.json"
    path.write_text(json.dumps(payload), encoding="utf-8")
    call_command("load_cv_seed", f"--path={path}")


def test_load_cv_seed_creates_records() -> None:
    call_command("load_cv_seed")
    person = models.Person.objects.get(slug="nicolas-mischler")
    kinds = set(person.chapters.values_list("kind", flat=True))
    assert kinds == {"work", "education", "milestone", "project", "hobby"}
    assert person.social_links.exists()
    assert models.Technology.objects.filter(slug="python").exists()
    assert models.SkillCategory.objects.exists()
    assert models.Skill.objects.exists()


def test_load_cv_seed_chapter_content() -> None:
    call_command("load_cv_seed")
    usz = models.Chapter.objects.get(organisation__startswith="Universitätsspital")
    assert usz.kind == "work" and usz.end is None
    assert usz.technologies.filter(slug="python").exists()
    project = models.Chapter.objects.get(kind="project")
    assert project.slug == "mycv" and project.visibility == "key"
    assert models.Chapter.objects.filter(kind="hobby").count() == 4


def test_load_cv_seed_links_certificate_to_chapter(tmp_path: Path) -> None:
    """A cert with chapter_key gets its chapter wired by the loader."""
    chapter = {
        "key": "job",
        "kind": "work",
        "title": "Engineer",
        "organisation": "ACME",
        "start": "2020-01-01",
        "technologies": ["python", "unknown"],
    }
    cert = {"chapter_key": "job", "name": "Linked", "issuer": "Body", "issue_date": "2020-12-01"}
    _load(tmp_path, _payload(chapters=[chapter], certificates=[cert]))
    linked = models.Certificate.objects.get(name="Linked")
    assert linked.chapter is not None and linked.chapter.title == "Engineer"
    assert [t.slug for t in linked.chapter.technologies.all()] == ["python"]


def test_load_cv_seed_supports_unlinked_certificate() -> None:
    call_command("load_cv_seed")
    assert models.Certificate.objects.filter(chapter__isnull=True).exists()


def test_load_cv_seed_is_idempotent() -> None:
    call_command("load_cv_seed")
    call_command("load_cv_seed")
    assert models.Person.objects.filter(slug="nicolas-mischler").count() == 1
    assert models.Chapter.objects.filter(kind="work").count() == 6
    assert models.Chapter.objects.filter(kind="education").count() == 3


def test_load_cv_seed_reload_replaces_chapters_with_media(tmp_path: Path) -> None:
    call_command("load_cv_seed")
    chapter = models.Chapter.objects.filter(kind="work").first()
    asset = models.MediaAsset.objects.create(file="x.pdf", kind="document")
    models.ChapterMedia.objects.create(chapter=chapter, media=asset)
    call_command("load_cv_seed")
    assert models.ChapterMedia.objects.count() == 0
    assert models.Chapter.objects.filter(kind="work").count() == 6


def test_load_cv_seed_flush() -> None:
    call_command("load_cv_seed")
    call_command("load_cv_seed", "--flush")
    assert models.Person.objects.count() == 1


def test_load_cv_seed_missing_file_raises(tmp_path: Path) -> None:
    missing = tmp_path / "nope.json"
    with pytest.raises(CommandError):
        call_command("load_cv_seed", f"--path={missing}")


def test_load_cv_seed_custom_path_without_keys(tmp_path: Path) -> None:
    chapter = {"kind": "work", "title": "Engineer", "start": "2020-01-01"}
    cert = {"name": "Standalone", "issuer": "Body", "issue_date": "2021-01-01"}
    _load(tmp_path, _payload(chapters=[chapter], certificates=[cert]))
    person = models.Person.objects.get(slug="test-person")
    assert person.chapters.count() == 1
    assert person.certificates.get().chapter is None


def test_load_cv_seed_fills_radio_stack_and_languages() -> None:
    """A fresh seed has a radio stack and languages derived from the skills (E1)."""
    call_command("load_cv_seed", "--flush", stdout=StringIO())
    assert models.Technology.objects.filter(show_in_radio=True).exists()
    codes = list(models.Language.objects.values_list("code", flat=True))
    assert codes == ["DE", "EN", "FR"]
    call_command("load_cv_seed", stdout=StringIO())
    assert models.Language.objects.count() == 3
