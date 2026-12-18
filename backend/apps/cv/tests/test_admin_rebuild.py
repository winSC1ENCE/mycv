"""Tests for the admin rebuild (U3, docs/concept/admin-umbau.md "Backend-Vertrag")."""

from __future__ import annotations

import datetime as dt
import importlib
from typing import Any

import pytest
from django.apps import apps as django_apps
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.utils import timezone
from rest_framework.test import APIClient

from apps.cv import models
from apps.exports import cv_design

from .factories import (
    AccessKeyFactory,
    CertificateFactory,
    ChapterFactory,
    MediaAssetFactory,
    PersonFactory,
    SkillCategoryFactory,
    SkillFactory,
    TechnologyFactory,
)


@pytest.fixture()
def person(db: None) -> models.Person:
    return PersonFactory()


@pytest.fixture()
def staff(db: None) -> APIClient:
    user = get_user_model().objects.create_user("boss", password="x", is_staff=True)
    client = APIClient()
    client.force_authenticate(user)
    return client


def results(resp: Any) -> list[dict[str, Any]]:
    data: list[dict[str, Any]] = resp.json()["results"]
    return data


# --- Technology (1) ---------------------------------------------------------


def test_technology_slug_generated_and_read_only(staff: APIClient) -> None:
    created = staff.post(
        "/api/technologies/", {"name": "C#", "level": 4, "slug": "x"}, format="json"
    )
    assert created.status_code == 201, created.content
    assert created.json()["slug"] == "c" and created.json()["level"] == 4
    second = staff.post("/api/technologies/", {"name": "C++"}, format="json").json()
    assert second["slug"] == "c-2" and second["level"] == 3
    patched = staff.patch("/api/technologies/c/", {"slug": "zzz", "level": 5}, format="json")
    assert patched.json()["slug"] == "c" and patched.json()["level"] == 5
    assert staff.patch("/api/technologies/c/", {"level": 6}, format="json").status_code == 400


def test_technology_delete(staff: APIClient) -> None:
    tech = TechnologyFactory()
    assert staff.delete(f"/api/technologies/{tech.pk}/").status_code == 204
    assert not models.Technology.objects.filter(pk=tech.pk).exists()


# --- Language (2) -----------------------------------------------------------


def test_language_crud_and_lock(staff: APIClient) -> None:
    created = staff.post(
        "/api/languages/", {"name": "German", "name_de": "Deutsch", "code": "de", "cefr": "C2"}
    )
    assert created.status_code == 201, created.content
    body = created.json()
    assert body["code"] == "DE"
    assert APIClient().get("/api/languages/").status_code == 200
    assert APIClient().post("/api/languages/", {}).status_code in (401, 403)
    url = f"/api/languages/{body['id']}/"
    assert staff.patch(url, {"cefr": "X9"}, format="json").status_code == 400
    assert staff.patch(url, {"code": "d"}, format="json").status_code == 400
    ok = staff.patch(url, {"cefr": "C1", "expected_updated_at": body["updated_at"]}, format="json")
    assert ok.status_code == 200 and ok.json()["cefr"] == "C1"
    stale = staff.patch(
        url, {"cefr": "B2", "expected_updated_at": "2000-01-01T00:00:00Z"}, format="json"
    )
    assert stale.status_code == 409
    assert staff.delete(url).status_code == 204
    assert str(models.Language(name="X", cefr="A1")) == "X (A1)"


# --- Public payload (3), palette (7) ----------------------------------------


def test_public_payload_stack_languages_palette(person: models.Person) -> None:
    TechnologyFactory(name="Hidden", slug="hidden", show_in_radio=False)
    TechnologyFactory(name="Off", slug="off", show_in_radio=True, is_published=False)
    TechnologyFactory(name="B", slug="b", show_in_radio=True, level=2, order=2, category="Tools")
    TechnologyFactory(name="A", slug="a", show_in_radio=True, level=5, order=1, category="")
    models.Language.objects.create(name="French", name_de="Franzoesisch", code="FR", cefr="B1")
    data = APIClient().get("/api/cv/").json()
    assert data["stack"] == [
        {"name": "A", "level": 5, "category": ""},
        {"name": "B", "level": 2, "category": "Tools"},
    ]
    assert data["languages"] == [
        {"code": "FR", "name": "French", "name_de": "Franzoesisch", "cefr": "B1"}
    ]
    assert data["radio_palette"] == "Salbei"
    assert set(data["palette"]) == {
        "name",
        "accent",
        "work",
        "school",
        "life",
        "bg",
        "surface",
        "ink",
        "muted",
    }
    assert data["palette"]["name"] == "Salbei"
    assert data["palette"]["accent"] == cv_design.palettes()["Salbei"]["accent"]
    assert "skill_categories" in data


def test_unknown_radio_palette_falls_back(person: models.Person) -> None:
    models.Person.objects.filter(pk=person.pk).update(radio_palette="Gone")
    assert APIClient().get("/api/cv/").json()["palette"]["name"] == cv_design.DEFAULT_PALETTE


def test_radio_palette_validation(person: models.Person, staff: APIClient) -> None:
    url = f"/api/cv/{person.slug}/"
    bad = staff.patch(url, {"radio_palette": "Nope"}, format="json")
    assert bad.status_code == 400 and "radio_palette" in bad.json()
    ok = staff.patch(url, {"radio_palette": "Mint"}, format="json")
    assert ok.status_code == 200 and ok.json()["radio_palette"] == "Mint"
    with pytest.raises(ValidationError):
        PersonFactory.build(radio_palette="Nope").full_clean()


def test_pdf_palette_empty_means_radio(person: models.Person, staff: APIClient) -> None:
    models.Person.objects.filter(pk=person.pk).update(radio_palette="Mint", pdf_palette="")
    person.refresh_from_db()
    assert cv_design.pdf_palette_name(person) == "Mint"
    person.pdf_palette = "Salbei"
    assert cv_design.pdf_palette_name(person) == "Salbei"
    person.pdf_palette = ""
    person.radio_palette = "Gone"
    assert cv_design.pdf_palette_name(person) == cv_design.DEFAULT_PALETTE
    options = staff.get("/api/cv/pdf/options/").json()
    assert options["person_default"]["palette"] == "Mint"


# --- Chapter (5) ------------------------------------------------------------


def test_chapter_admin_lists_unpublished_certificates(
    person: models.Person, staff: APIClient
) -> None:
    chapter = ChapterFactory(person=person)
    CertificateFactory(person=person, name="Live", chapter=chapter)
    CertificateFactory(person=person, name="Draft", chapter=chapter, is_published=False)
    body = results(staff.get("/api/admin/chapters/"))
    assert sorted(c["name"] for c in body[0]["certificates"]) == ["Draft", "Live"]


def test_chapter_admin_has_no_is_published_and_public_uses_visibility(
    person: models.Person, staff: APIClient
) -> None:
    payload = {"kind": "work", "title": "Job", "start": "2020-01-01", "is_published": False}
    body = staff.post("/api/admin/chapters/", payload, format="json").json()
    assert "is_published" not in body and body["slug"] == "job"
    private = ChapterFactory(person=person, title="Secret", visibility="private")
    assert private.slug == "secret"
    titles = [c["title"] for c in APIClient().get("/api/cv/").json()["chapters"]]
    assert titles == ["Job"]


# --- Certificate (6) --------------------------------------------------------


def test_certificate_requires_chapter_and_filters(person: models.Person, staff: APIClient) -> None:
    chapter = ChapterFactory(person=person)
    other = ChapterFactory(person=person, title="Other")
    base = {"name": "C", "issuer": "I", "issue_date": "2024-01-01"}
    assert staff.post("/api/certificates/", base, format="json").status_code == 400
    missing = staff.post("/api/certificates/", {**base, "chapter": None}, format="json")
    assert missing.status_code == 400 and "chapter" in missing.json()
    ok = staff.post("/api/certificates/", {**base, "chapter": chapter.pk}, format="json")
    assert ok.status_code == 201, ok.content
    legacy = CertificateFactory(person=person, name="Legacy", chapter=None)
    CertificateFactory(person=person, name="Elsewhere", chapter=other)
    assert [c["name"] for c in results(staff.get("/api/certificates/", {"orphans": 1}))] == [
        "Legacy"
    ]
    by_chapter = results(staff.get("/api/certificates/", {"chapter": chapter.pk}))
    assert [c["name"] for c in by_chapter] == ["C"]
    assert len(results(staff.get("/api/certificates/", {"chapter": "x"}))) == 3
    # a legacy row can be edited without a chapter, but not set to none explicitly
    url = f"/api/certificates/{legacy.pk}/"
    assert staff.patch(url, {"name": "N"}, format="json").status_code == 200
    assert staff.patch(url, {"chapter": None}, format="json").status_code == 400
    assert staff.patch(url, {"chapter": other.pk}, format="json").status_code == 200
    assert staff.patch(url, {"name": "N2"}, format="json").status_code == 200
    # filters are staff-only; the public only sees published ones
    models.Certificate.objects.filter(pk=legacy.pk).update(is_published=False)
    public = results(APIClient().get("/api/certificates/", {"orphans": 1}))
    assert "Legacy" not in [c["name"] for c in public]


# --- PrivacySection (8) -----------------------------------------------------


def test_privacy_sections_admin_and_public(db: None, staff: APIClient) -> None:
    models.PrivacySection.objects.all().delete()
    made = staff.post(
        "/api/admin/privacy-sections/",
        {"key": "hosting", "title": "Hosting", "title_de": "Hosting", "body": "b", "order": 2},
        format="json",
    )
    assert made.status_code == 201, made.content
    for extra in ({"key": "hidden", "is_visible": False}, {"key": "first", "order": 1}):
        resp = staff.post("/api/admin/privacy-sections/", {"title": "T", **extra}, format="json")
        assert resp.status_code == 201, resp.content
    too_long = staff.post(
        "/api/admin/privacy-sections/", {"key": "long", "title": "L", "body": "x" * 4001}
    )
    assert too_long.status_code == 400
    public = APIClient().get("/api/privacy-sections/")
    assert [s["key"] for s in public.json()] == ["first", "hosting"]
    assert "is_visible" not in public.json()[0]
    assert APIClient().get("/api/admin/privacy-sections/").status_code in (401, 403)
    pk = made.json()["id"]
    stale = staff.patch(
        f"/api/admin/privacy-sections/{pk}/",
        {"body": "x", "expected_updated_at": "2000-01-01T00:00:00Z"},
        format="json",
    )
    assert stale.status_code == 409
    fresh = staff.get(f"/api/admin/privacy-sections/{pk}/").json()["updated_at"]
    ok = staff.patch(
        f"/api/admin/privacy-sections/{pk}/",
        {"body": "y", "expected_updated_at": fresh},
        format="json",
    )
    assert ok.status_code == 200 and ok.json()["body"] == "y"
    assert "expected_updated_at" not in ok.json()
    assert staff.delete(f"/api/admin/privacy-sections/{pk}/").status_code == 204
    assert str(models.PrivacySection(key="k")) == "k"


# --- MediaAsset (9) ---------------------------------------------------------


def test_media_usage_and_filters(person: models.Person, staff: APIClient) -> None:
    chapter = ChapterFactory(person=person, title="Chap")
    used = MediaAssetFactory()
    models.ChapterMedia.objects.create(chapter=chapter, media=used)
    cert_media = MediaAssetFactory()
    CertificateFactory(person=person, name="Cert", chapter=chapter, media=cert_media)
    photo = MediaAssetFactory()
    funny = MediaAssetFactory()
    models.Person.objects.filter(pk=person.pk).update(photo=photo, photo_funny=funny)
    doc = MediaAssetFactory(kind="document")
    unused = MediaAssetFactory(alt_text="free")
    usage = {m["id"]: m["usage"] for m in results(staff.get("/api/media-assets/"))}
    assert usage[used.pk] == [{"type": "chapter", "id": chapter.pk, "label": "Chap"}]
    assert usage[cert_media.pk][0]["type"] == "certificate"
    assert usage[cert_media.pk][0]["chapter_id"] == chapter.pk
    assert usage[photo.pk][0] == {"type": "person", "id": person.pk, "label": person.full_name}
    assert usage[funny.pk][0]["type"] == "person"
    assert usage[unused.pk] == []
    free = results(staff.get("/api/media-assets/", {"unused": 1}))
    assert sorted(m["id"] for m in free) == sorted([doc.pk, unused.pk])
    docs = results(staff.get("/api/media-assets/", {"kind": "document"}))
    assert [m["id"] for m in docs] == [doc.pk]
    detail = staff.get(f"/api/media-assets/{unused.pk}/").json()
    assert detail["license"] == "own" and detail["focal_x"] == 0.5


def test_media_search_and_delete_guard(person: models.Person, staff: APIClient) -> None:
    chapter = ChapterFactory(person=person)
    attached = MediaAssetFactory(alt_text="Harbour view")
    models.ChapterMedia.objects.create(chapter=chapter, media=attached)
    free = MediaAssetFactory(alt_text="Mountain", credit_author="Zed")
    hits = results(staff.get("/api/media-assets/", {"search": "harbour"}))
    assert [m["id"] for m in hits] == [attached.pk]
    by_author = results(staff.get("/api/media-assets/", {"search": "zed"}))
    assert [m["id"] for m in by_author] == [free.pk]
    blocked = staff.delete(f"/api/media-assets/{attached.pk}/")
    assert blocked.status_code == 409 and "detail" in blocked.json()
    assert models.MediaAsset.objects.filter(pk=attached.pk).exists()
    assert staff.delete(f"/api/media-assets/{free.pk}/").status_code == 204


def test_media_license_validation(staff: APIClient) -> None:
    asset = MediaAssetFactory()
    url = f"/api/media-assets/{asset.pk}/"
    bad = staff.patch(url, {"license": "cc0"}, format="json")
    assert bad.status_code == 400 and "credit_author" in bad.json()
    ok = staff.patch(
        url,
        {"license": "cc0", "credit_author": "A", "credit_source_url": "https://e.org/x"},
        format="json",
    )
    assert ok.status_code == 200 and ok.json()["license"] == "cc0"
    assert staff.patch(url, {"alt_text": "kept"}, format="json").status_code == 200


# --- AccessKey (10) ---------------------------------------------------------


def test_access_key_delete_guard_and_label(person: models.Person, staff: APIClient) -> None:
    future = timezone.now() + dt.timedelta(days=3)
    active = AccessKeyFactory(person=person, expires_at=future)
    url = f"/api/access-keys/{active.pk}/"
    assert staff.delete(url).status_code == 409
    staff.patch(url, {"is_active": False}, format="json")
    assert staff.delete(url).status_code == 204
    expired = AccessKeyFactory(person=person, expires_at=timezone.now() - dt.timedelta(days=1))
    assert staff.delete(f"/api/access-keys/{expired.pk}/").status_code == 204
    body = {"person": person.pk, "expires_at": future.isoformat()}
    assert staff.post("/api/access-keys/", body, format="json").status_code == 400
    blank = staff.post("/api/access-keys/", {**body, "label": ""}, format="json")
    assert blank.status_code == 400
    named = staff.post("/api/access-keys/", {**body, "label": "ACME"}, format="json")
    assert named.status_code == 201


# --- Migrations (data) ------------------------------------------------------


def _migration(name: str) -> Any:
    return importlib.import_module(f"apps.cv.migrations.{name}")


def test_migration_technology_levels_and_languages(db: None) -> None:
    mod = _migration("0031_technology_level_language")
    low, high, plain = (TechnologyFactory(slug=s) for s in ("low", "high", "plain"))
    category = SkillCategoryFactory(name="Languages", slug="languages")
    code = SkillCategoryFactory(name="Code", slug="code")
    SkillFactory(category=code, level=2).technologies.add(low, high)
    SkillFactory(category=code, level=5).technologies.add(high)
    SkillFactory(category=category, name="German", name_de="Deutsch", level=5, order=0)
    SkillFactory(category=category, name="Klingon", level=1, order=1)
    mod.technology_levels_from_skills(django_apps, None)
    mod.languages_from_skills(django_apps, None)
    levels = dict(models.Technology.objects.values_list("slug", "level"))
    assert levels == {"low": 2, "high": 5, "plain": 3}
    langs = list(models.Language.objects.values_list("name", "name_de", "code", "cefr"))
    assert langs == [("German", "Deutsch", "DE", "C2"), ("Klingon", "Klingon", "KL", "A1")]
    assert plain.level == 3


@pytest.mark.parametrize("dash", ["-", "\u2013", "\u2014"])
def test_migration_languages_split_at_any_dash(db: None, dash: str) -> None:
    mod = _migration("0031_technology_level_language")
    category = SkillCategoryFactory(name="Languages", slug="languages")
    SkillFactory(
        category=category,
        name=f"German {dash} native",
        name_de=f"Deutsch {dash} Muttersprache",
        level=5,
    )
    mod.languages_from_skills(django_apps, None)
    langs = list(models.Language.objects.values_list("name", "name_de", "code"))
    assert langs == [("German", "Deutsch", "DE")]


def test_migration_repairs_dash_language_names(db: None) -> None:
    """0036 fixes rows 0031 created from em-dash names; admin-chosen codes stay."""
    mod = _migration("0036_language_dash_names")
    em = "\u2014"
    models.Language.objects.create(
        name=f"German {em} native", name_de=f"Deutsch {em} Muttersprache", code="GE", cefr="C2"
    )
    models.Language.objects.create(name=f"English {em} good", name_de="", code="UK", cefr="B2")
    models.Language.objects.create(name="French", name_de="Franzoesisch", code="FR", cefr="B1")
    mod.repair_language_names(django_apps, None)
    langs = list(models.Language.objects.order_by("id").values_list("name", "name_de", "code"))
    assert langs == [
        ("German", "Deutsch", "DE"),
        ("English", "English", "UK"),
        ("French", "Franzoesisch", "FR"),
    ]


def test_migration_keeps_existing_radio_selection(db: None) -> None:
    """A curated radio selection (production) is not widened by the skill carry-over."""
    mod = _migration("0031_technology_level_language")
    chosen = TechnologyFactory(slug="chosen", show_in_radio=True)
    other = TechnologyFactory(slug="other", show_in_radio=False, category="")
    SkillFactory(category=SkillCategoryFactory(name="Code", slug="code"), level=4).technologies.add(
        other
    )
    mod.technology_levels_from_skills(django_apps, None)
    flags = dict(models.Technology.objects.values_list("slug", "show_in_radio"))
    assert flags == {"chosen": True, "other": False}
    other.refresh_from_db()
    assert (other.level, other.category) == (4, "Code")
    assert chosen.pk


def test_migration_chapters_private_and_slugs(person: models.Person) -> None:
    mod = _migration("0033_chapter_visibility_only")
    draft = ChapterFactory(person=person, title="Draft", is_published=False)
    models.Chapter.objects.filter(pk=draft.pk).update(slug="", is_published=False)
    models.Chapter.objects.create(person=person, kind="hobby", title="Draft", slug="draft")
    kept = ChapterFactory(person=person, title="Kept")
    mod.unpublished_to_private(django_apps, None)
    mod.fill_slugs(django_apps, None)
    draft.refresh_from_db()
    assert (draft.visibility, draft.is_published, draft.slug) == ("private", True, "draft-2")
    kept.refresh_from_db()
    assert (kept.visibility, kept.slug) == ("public", "kept")


def test_migration_privacy_seed_is_idempotent(db: None) -> None:
    mod = _migration("0034_privacysection")
    models.PrivacySection.objects.all().delete()
    mod.seed_sections(django_apps, None)
    mod.seed_sections(django_apps, None)
    keys = list(models.PrivacySection.objects.values_list("key", flat=True))
    assert keys[0] == "overview" and "imprint" not in keys and len(keys) == len(set(keys)) == 8
    section = models.PrivacySection.objects.get(key="hosting")
    assert "Hetzner" in section.body and "Hetzner" in section.body_de
