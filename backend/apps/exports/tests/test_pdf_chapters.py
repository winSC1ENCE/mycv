"""PDF export from chapters: same output as the legacy tables, fallback, filters, precision."""

from __future__ import annotations

import datetime as dt
from typing import Any

import pytest
from django.apps import apps
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from apps.cv import models
from apps.cv.chapters import adopt_legacy
from apps.cv.tests.factories import (
    CertificateFactory,
    EducationFactory,
    ExperienceFactory,
    MediaAssetFactory,
    PersonFactory,
    ProjectFactory,
    TechnologyFactory,
)
from apps.exports import cv_design
from apps.exports.views import _cert_entries

pytestmark = pytest.mark.django_db

TODAY = dt.date(2026, 12, 4)
COLORS = cv_design.tokens(cv_design.palettes()[cv_design.DEFAULT_PALETTE])


def _build(person: models.Person, lang: str = "en", **kw: Any) -> cv_design.CvDesign:
    return cv_design.build(
        person,
        lang,
        colors=COLORS,
        public_url="https://cv.example.test/",
        photo_path=None,
        today=TODAY,
        **kw,
    )


def _legacy_person() -> models.Person:
    person = PersonFactory()
    tech = TechnologyFactory(name="Python")
    for n in range(3):
        exp = ExperienceFactory(
            person=person,
            role=f"Role {n}",
            role_de=f"Rolle {n}",
            company=f"Company {n}",
            start_date=dt.date(2015 + 2 * n, 3 + n, 1),
            end_date=None if n == 2 else dt.date(2016 + 2 * n, 8, 15),
            description="- First point.\n- Second point.\n- Third point.",
        )
        exp.technologies.add(tech)
    for n in range(2):
        EducationFactory(
            person=person,
            degree=f"Degree {n}",
            institution=f"School {n}",
            start_date=dt.date(2000 + 4 * n, 9, 1),
            end_date=None if n == 1 else dt.date(2003, 6, 30),
            description="Studied hard. Passed.",
        )
    ProjectFactory(person=person, name="Shown", slug="shown", repo_url="https://github.com/x/y")
    models.Project.objects.filter(slug="shown").update(show_in_pdf=True, description="Does it.")
    ProjectFactory(person=person, name="Hidden", slug="hidden", url="https://example.test/p/")
    ProjectFactory(person=person, name="Offline", slug="offline", is_published=False)
    return person


@pytest.mark.parametrize("lang", ["de", "en"])
@pytest.mark.parametrize("full", [False, True])
def test_chapters_give_the_same_design_data_as_the_legacy_tables(lang: str, full: bool) -> None:
    person = _legacy_person()
    legacy = _build(person, lang, full=full)
    adopt_legacy(apps)
    assert cv_design.load_source(person, lang, {}).migrated
    chapters = _build(person, lang, full=full)
    assert chapters == legacy
    slugs = ("hidden", "shown", "offline")
    picked = _build(person, lang, full=True, project_slugs=slugs)
    assert [p.name for p in picked.projects] == ["Hidden", "Shown"]


def test_without_chapters_the_legacy_tables_are_read() -> None:
    person = _legacy_person()
    source = cv_design.load_source(person, "en", {})
    assert not source.migrated
    assert [e.title for e in source.work] == ["Role 2", "Role 1", "Role 0"]
    assert len(source.education) == 2
    assert _build(person).experience[0].title == "Role 2"


def test_hobby_chapters_replace_the_extras_interests() -> None:
    person = PersonFactory()
    assert _build(person).interests == tuple(cv_design.extras()["en"]["interests"])
    for order, (en, de) in enumerate([("Cycling", "Velo"), ("Chess", "")]):
        models.Chapter.objects.create(
            person=person, kind="hobby", title=en, title_de=de, order=order, start=None
        )
    models.Chapter.objects.create(
        person=person, kind="hobby", title="Secret", visibility="private", start=None
    )
    assert _build(person, "en").interests == ("Cycling", "Chess")
    assert _build(person, "de").interests == ("Velo", "Chess")


def _work(person: models.Person, **kw: Any) -> models.Chapter:
    defaults: dict[str, Any] = {
        "kind": "work",
        "title": "Engineer",
        "organisation": "ACME",
        "start": dt.date(2020, 1, 1),
    }
    return models.Chapter.objects.create(person=person, **(defaults | kw))


def test_unpublished_and_private_chapters_are_not_exported_but_key_is() -> None:
    person = PersonFactory()
    _work(person, title="Public", order=0)
    _work(person, title="Keyed", visibility="key", order=1)
    _work(person, title="Private", visibility="private", order=2)
    _work(person, title="Draft", is_published=False, order=3)
    titles = [j.title for j in _build(person).experience]
    assert titles == ["Public", "Keyed"]


def test_unpublished_chapters_alone_do_not_bring_the_legacy_rows_back() -> None:
    person = PersonFactory()
    ExperienceFactory(person=person, role="Old")
    _work(person, is_published=False)
    assert _build(person).experience == ()


def test_precision_decides_the_period_and_the_timeline_position() -> None:
    person = PersonFactory()
    _work(person, title="Month", start=dt.date(2019, 3, 1), end=dt.date(2020, 5, 10), order=0)
    _work(
        person,
        title="Year",
        start=dt.date(2010, 9, 1),
        start_precision="year",
        end=dt.date(2012, 1, 1),
        end_precision="year",
        order=1,
    )
    _work(person, title="Ongoing", start=dt.date(2021, 1, 1), order=2)
    models.Chapter.objects.create(
        person=person,
        kind="education",
        title="MSc",
        organisation="Uni",
        start=dt.date(2005, 10, 1),
        start_precision="year",
        end=dt.date(2008, 3, 1),
        end_precision="year",
    )
    design = _build(person)
    periods = [j.period for j in design.experience]
    assert periods == ["01/2021 - present", "03/2019 - 05/2020", "2010 - 2012"]
    assert _build(person, "de").experience[0].period == "01/2021 - heute"
    assert design.education[0].period == "2005 - 2008"
    ongoing, month, year = design.work
    assert (month.start, month.end) == (pytest.approx(2019 + 2 / 12), pytest.approx(2020 + 5 / 12))
    assert (year.start, year.end) == (2010.0, pytest.approx(2012.95))
    assert ongoing.end == pytest.approx(2026 + 12 / 12)
    assert (design.edu[0].start, design.edu[0].end) == (2005.0, pytest.approx(2008.95))


def test_short_title_wins_over_the_extras_label() -> None:
    person = PersonFactory()
    _work(person, short_title="Short", short_title_de="Kurz", organisation="Some Long Company")
    assert _build(person, "en").work[0].label == "Short"
    assert _build(person, "de").work[0].label == "Kurz"
    ch = models.Chapter.objects.get()
    ch.short_title = ch.short_title_de = ""
    ch.save()
    assert _build(person).work[0].label == "Some Long Co"[:12]
    assert (
        cv_design.load_source(person, "en", {"Some Long Company": "SLC"}).work[0].short_title
        == "SLC"
    )


def test_details_fall_back_to_the_summary_and_techs_show_in_full() -> None:
    person = PersonFactory()
    chapter = _work(person, summary="Only a summary.")
    chapter.technologies.add(TechnologyFactory(name="Rust"))
    design = _build(person, full=True)
    assert design.experience[0].points == ("Only a summary.",)
    assert design.experience[0].techs == ("Rust",)


def test_project_chapters_follow_show_in_pdf_and_slugs() -> None:
    person = PersonFactory()
    a = ProjectFactory(person=person, name="A", slug="a")
    b = ProjectFactory(person=person, name="B", slug="b")
    _work(person)
    kw: dict[str, Any] = {"person": person, "kind": "project", "start": dt.date(2024, 1, 1)}
    models.Chapter.objects.create(
        title="A", show_in_pdf=True, legacy_model="project", legacy_id=a.pk, order=0, **kw
    )
    models.Chapter.objects.create(
        title="B", legacy_model="project", legacy_id=b.pk, order=1, url="https://x.test/", **kw
    )
    models.Chapter.objects.create(title="Private", show_in_pdf=True, visibility="private", **kw)
    models.Chapter.objects.create(title="Own", show_in_pdf=True, order=5, **kw)
    assert [p.name for p in _build(person, full=True).projects] == ["A", "Own"]
    picked = _build(person, full=True, project_slugs=("b", "a", "zzz"))
    assert [p.name for p in picked.projects] == ["B", "A"]
    assert picked.projects[0].host == "Web"


def test_prefetched_chapters_need_a_fixed_number_of_queries(
    django_assert_max_num_queries: Any,
) -> None:
    person = PersonFactory()
    for n in range(8):
        _work(person, title=f"Job {n}", order=n).technologies.add(TechnologyFactory())
    person = models.Person.objects.get(pk=person.pk)
    with django_assert_max_num_queries(14):
        _build(person, full=True)


def _cert_person() -> models.Person:
    person = PersonFactory()
    work = _work(person, location="Bern", end=dt.date(2022, 3, 1))
    ongoing = _work(person, title="Now", organisation="Beta", order=1)
    edu = models.Chapter.objects.create(
        person=person,
        kind="education",
        title="Degree",
        organisation="ETH",
        start=dt.date(2015, 9, 1),
        start_precision="year",
        end=dt.date(2018, 6, 1),
        end_precision="year",
    )
    edu_open = models.Chapter.objects.create(
        person=person,
        kind="education",
        title="Open",
        start=dt.date(2019, 9, 1),
        start_precision="year",
        order=1,
    )
    for chapter, role in [
        (work, "attachment"),
        (ongoing, "attachment"),
        (edu, "attachment"),
        (edu_open, "attachment"),
        (work, "cover"),
    ]:
        models.ChapterMedia.objects.create(chapter=chapter, media=MediaAssetFactory(), role=role)
    models.ChapterMedia.objects.create(
        chapter=work, media=MediaAssetFactory(kind="video"), role="attachment"
    )
    return person


def test_certificate_bundle_uses_attachments_of_chapters() -> None:
    person = _cert_person()
    # Legacy rows with a scan are ignored once chapters exist.
    ExperienceFactory(person=person, role="Legacy", media=MediaAssetFactory())
    entries = _cert_entries(person, "en")
    assert [(e.kicker, e.title, e.dates, e.is_education) for e in entries] == [
        ("Experience", "Engineer", "2020-01 \u2014 2022-03", False),
        ("Experience", "Now", "2020-01 \u2014 Present", False),
        ("Education", "Open", "2019", True),
        ("Education", "Degree", "2015 \u2014 2018", True),
    ]
    assert entries[0].subtitle == "ACME · Bern"
    assert entries[3].subtitle == "ETH"
    assert _cert_entries(person, "de")[0].kicker == "Erfahrung"
    assert _cert_entries(person, "de")[2].kicker == "Ausbildung"


def test_certificate_bundle_falls_back_to_the_legacy_media() -> None:
    person = PersonFactory()
    ExperienceFactory(person=person, role="Legacy", media=MediaAssetFactory())
    assert [e.title for e in _cert_entries(person, "en")] == ["Legacy"]
    CertificateFactory(person=person)


@pytest.mark.parametrize("variant", ["onepager", "full"])
def test_pdf_endpoint_renders_from_chapters(variant: str) -> None:
    person = _legacy_person()
    models.Person.objects.filter(pk=person.pk).update(is_published=True)
    adopt_legacy(apps)
    user = get_user_model().objects.create_user(username="staff", password="x", is_staff=True)
    client = APIClient()
    client.force_authenticate(user=user)
    resp = client.get(
        "/api/cv/pdf/", {"variant": variant, "projects": "shown"} if variant == "full" else {}
    )
    assert resp.status_code == 200
    assert resp.content.startswith(b"%PDF")


def test_work_runs_newest_first_whatever_the_admin_order() -> None:
    person = PersonFactory()
    _work(person, title="Old", start=dt.date(2010, 1, 1), order=0)
    _work(person, title="New", start=dt.date(2022, 1, 1), order=5)
    _work(person, title="Same year, later in admin", start=dt.date(2022, 1, 1), order=6)
    assert [j.title for j in _build(person).experience] == [
        "New",
        "Same year, later in admin",
        "Old",
    ]
