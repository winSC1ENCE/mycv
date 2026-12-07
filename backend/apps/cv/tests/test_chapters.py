"""Tests for Chapter, ChapterMedia and the legacy takeover (adopt/revert, migration 0018)."""

from __future__ import annotations

import datetime as dt
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from django.apps import apps as global_apps
from django.core.management import call_command
from django.db import IntegrityError, connection, transaction
from django.db.migrations.executor import MigrationExecutor

from apps.cv import chapters, models
from apps.cv.tests import factories

pytestmark = pytest.mark.django_db

EXTRAS = {
    "de": {"interests": ["Handwerk", "Gitarre", "Extra"]},
    "en": {"interests": ["Craftsmanship", "Guitar"]},
    "short": {
        "Berner Fachhochschule": "BFH",
        "ETH": {"de": "ETH-de", "en": "ETH-en"},
        "Gitarre": {"de": "Git"},
        "Guitar": {"en": "Gtr"},
    },
}


@pytest.mark.parametrize(
    ("value", "precision", "expected"),
    [
        (dt.date(2012, 3, 4), "year", dt.date(2012, 12, 31)),
        (dt.date(2012, 2, 4), "month", dt.date(2012, 2, 29)),
        (dt.date(2013, 2, 4), "month", dt.date(2013, 2, 28)),
        (dt.date(2012, 3, 4), "day", dt.date(2012, 3, 4)),
        (None, "year", None),
    ],
)
def test_end_for_precision(value: dt.date | None, precision: str, expected: dt.date | None) -> None:
    assert chapters.end_for_precision(value, precision) == expected


def test_save_normalises_end() -> None:
    person = factories.PersonFactory()
    chapter = models.Chapter.objects.create(
        person=person,
        kind="work",
        title="T",
        start=dt.date(2020, 1, 1),
        end=dt.date(2021, 5, 3),
        end_precision="year",
    )
    assert chapter.end == dt.date(2021, 12, 31)
    assert str(chapter) == "work: T"


def test_start_nullable_only_for_hobby() -> None:
    person = factories.PersonFactory()
    models.Chapter.objects.create(person=person, kind="hobby", title="Guitar", start=None)
    with pytest.raises(IntegrityError), transaction.atomic():
        models.Chapter.objects.create(person=person, kind="work", title="Job", start=None)


def test_ordering_and_media_str() -> None:
    person = factories.PersonFactory()
    old = models.Chapter.objects.create(
        person=person, kind="work", title="old", start=dt.date(2000, 1, 1)
    )
    new = models.Chapter.objects.create(
        person=person, kind="work", title="new", start=dt.date(2020, 1, 1)
    )
    assert list(models.Chapter.objects.all()) == [new, old]
    asset = models.MediaAsset.objects.create(file="x.pdf", kind="document")
    media = models.ChapterMedia.objects.create(chapter=new, media=asset)
    assert media.role == "attachment"
    assert str(media) == f"{new.pk}: attachment"


def _legacy_rows() -> dict[str, Any]:
    person = factories.PersonFactory()
    tech = factories.TechnologyFactory()
    asset = models.MediaAsset.objects.create(file="z.pdf", kind="document")
    exp = models.Experience.objects.create(
        person=person,
        role="Eng",
        role_de="Ing",
        company="Acme",
        start_date=dt.date(2020, 1, 1),
        end_date=dt.date(2021, 2, 10),
        description="d",
        media=asset,
        order=3,
    )
    exp.technologies.add(tech)
    edu = models.Education.objects.create(
        person=person,
        degree="MSc",
        institution="Berner Fachhochschule",
        start_date=dt.date(2010, 9, 1),
        end_date=dt.date(2013, 6, 30),
        media=asset,
    )
    models.TimelineEntry.objects.create(
        person=person, date=dt.date(2015, 5, 5), kind="award", title="A"
    )
    models.TimelineEntry.objects.create(
        person=person, date=dt.date(2016, 6, 6), kind="milestone", title="M"
    )
    code = models.Project.objects.create(
        person=person, name="P1", slug="p1", repo_url="https://example.com/r", show_in_pdf=True
    )
    code.technologies.add(tech)
    code.media.add(asset)
    models.Project.objects.create(person=person, name="P2", slug="p2")
    cert_exp = models.Certificate.objects.create(
        person=person, name="C1", issuer="I", issue_date=dt.date(2021, 1, 1), experience=exp
    )
    cert_edu = models.Certificate.objects.create(
        person=person, name="C2", issuer="I", issue_date=dt.date(2021, 1, 1), education=edu
    )
    cert_none = models.Certificate.objects.create(
        person=person, name="C3", issuer="I", issue_date=dt.date(2021, 1, 1)
    )
    return {
        "exp": exp,
        "edu": edu,
        "cert_exp": cert_exp,
        "cert_edu": cert_edu,
        "cert_none": cert_none,
        "tech": tech,
    }


def test_adopt_maps_all_sources() -> None:
    rows = _legacy_rows()
    counts = chapters.adopt_legacy(global_apps, EXTRAS)
    assert counts == {
        "experience": 1,
        "education": 1,
        "timeline": 2,
        "project": 2,
        "hobby": 2,
        "project_no_subtype": 1,
    }
    work = models.Chapter.objects.get(legacy_model="experience")
    assert (work.kind, work.title, work.title_de, work.organisation) == (
        "work",
        "Eng",
        "Ing",
        "Acme",
    )
    assert work.details == "d" and work.order == 3 and work.visibility == "public"
    assert work.start_precision == "month" and work.end == dt.date(2021, 2, 28)
    assert list(work.technologies.all()) == [rows["tech"]]
    assert work.chapter_media.get().role == "attachment"
    edu = models.Chapter.objects.get(legacy_model="education")
    assert edu.end == dt.date(2013, 12, 31) and edu.end_precision == "year"
    assert edu.short_title == "BFH" and edu.short_title_de == "BFH"
    assert edu.chapter_media.count() == 1
    award = models.Chapter.objects.get(legacy_model="timeline", title="A")
    assert (award.kind, award.subtype, award.start_precision, award.end) == (
        "milestone",
        "award",
        "day",
        None,
    )
    assert models.Chapter.objects.get(legacy_model="timeline", title="M").subtype == ""
    code = models.Chapter.objects.get(legacy_model="project", title="P1")
    assert code.subtype == "code" and code.visibility == "key" and code.show_in_pdf
    assert code.repo_url == "https://example.com/r"
    assert code.chapter_media.get().role == "gallery"
    assert models.Chapter.objects.get(legacy_model="project", title="P2").subtype == ""
    hobby = models.Chapter.objects.get(legacy_model="hobby", legacy_id=1)
    assert (hobby.title, hobby.title_de, hobby.start, hobby.visibility) == (
        "Guitar",
        "Gitarre",
        None,
        "public",
    )
    assert (hobby.short_title, hobby.short_title_de) == ("Gtr", "Git")
    rows["cert_exp"].refresh_from_db()
    rows["cert_edu"].refresh_from_db()
    rows["cert_none"].refresh_from_db()
    assert rows["cert_exp"].chapter == work
    assert rows["cert_edu"].chapter == edu
    assert rows["cert_none"].chapter is None


def test_adopt_idempotent_and_revert_keeps_manual() -> None:
    _legacy_rows()
    person = models.Person.objects.get()
    manual = models.Chapter.objects.create(
        person=person, kind="work", title="by hand", start=dt.date(2000, 1, 1)
    )
    chapters.adopt_legacy(global_apps, EXTRAS)
    total = models.Chapter.objects.count()
    media_total = models.ChapterMedia.objects.count()
    chapters.adopt_legacy(global_apps, EXTRAS)
    assert models.Chapter.objects.count() == total == 9
    assert models.ChapterMedia.objects.count() == media_total == 3
    chapters.revert_legacy(global_apps)
    assert list(models.Chapter.objects.all()) == [manual]
    assert models.ChapterMedia.objects.count() == 0
    assert not models.Certificate.objects.exclude(chapter=None).exists()


def test_adopt_without_person_or_extras_file(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    assert chapters.adopt_legacy(global_apps, {})["hobby"] == 0
    factories.PersonFactory()
    assert chapters.adopt_legacy(global_apps, {})["hobby"] == 0
    assert chapters.load_extras(tmp_path / "missing.toml") == {}
    monkeypatch.setattr(chapters, "EXTRAS_PATH", tmp_path / "missing.toml")
    assert chapters.adopt_legacy(global_apps)["hobby"] == 0


def test_shipped_extras_give_hobbies() -> None:
    factories.PersonFactory()
    counts = chapters.adopt_legacy(global_apps)
    assert counts["hobby"] == 4
    assert models.Chapter.objects.get(legacy_model="hobby", legacy_id=0).title_de == "Handwerk"


def test_seed_takeover() -> None:
    call_command("load_cv_seed")
    counts = chapters.adopt_legacy(global_apps, EXTRAS)
    assert models.Chapter.objects.filter(kind="work").count() == counts["experience"] == 6
    assert models.Chapter.objects.filter(kind="education").count() == counts["education"] == 3
    assert models.Chapter.objects.filter(kind="milestone").count() == counts["timeline"] == 3
    assert models.Chapter.objects.filter(kind="project").count() == counts["project"] == 1
    assert counts["project_no_subtype"] == 1
    usz = models.Chapter.objects.get(
        legacy_model="experience", organisation__startswith="Universitätsspital"
    )
    assert usz.start == dt.date(2023, 11, 1) and usz.end is None
    assert usz.technologies.filter(slug="python").exists()
    cert = models.Certificate.objects.get()
    if cert.experience_id is not None:
        expected = models.Chapter.objects.get(
            legacy_model="experience", legacy_id=cert.experience_id
        )
    elif cert.education_id is not None:
        expected = models.Chapter.objects.get(legacy_model="education", legacy_id=cert.education_id)
    else:
        expected = None
    assert cert.chapter == expected


@pytest.fixture
def at_latest() -> Iterator[None]:
    yield
    executor = MigrationExecutor(connection)
    executor.migrate(executor.loader.graph.leaf_nodes())


@pytest.mark.django_db(transaction=True)
def test_migration_forward_backward_forward(at_latest: None) -> None:
    before = [("cv", "0017_chapter_models")]
    after = [("cv", "0018_chapter_data")]
    executor = MigrationExecutor(connection)
    executor.migrate(before)
    old = executor.loader.project_state(before).apps
    person = old.get_model("cv", "Person").objects.create(
        slug="m", first_name="M", last_name="M", title="T", email="m@example.com"
    )
    exp = old.get_model("cv", "Experience").objects.create(
        person=person, role="R", company="C", start_date=dt.date(2020, 1, 1)
    )
    old.get_model("cv", "Certificate").objects.create(
        person=person, name="N", issuer="I", issue_date=dt.date(2021, 1, 1), experience=exp
    )

    executor = MigrationExecutor(connection)
    executor.migrate(after)
    new = executor.loader.project_state(after).apps
    chapter_model = new.get_model("cv", "Chapter")
    assert chapter_model.objects.filter(kind="work").count() == 1
    assert chapter_model.objects.filter(kind="hobby").count() == 4
    assert new.get_model("cv", "Certificate").objects.get().chapter_id is not None

    executor = MigrationExecutor(connection)
    executor.migrate(before)
    back = executor.loader.project_state(before).apps
    assert back.get_model("cv", "Chapter").objects.count() == 0
    assert back.get_model("cv", "Experience").objects.count() == 1

    executor = MigrationExecutor(connection)
    executor.migrate(after)
    again = executor.loader.project_state(after).apps
    assert again.get_model("cv", "Chapter").objects.count() == 5
