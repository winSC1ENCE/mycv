"""Tests for the CV PDF export endpoint (staff-only, normal theme, de/en)."""

from __future__ import annotations

import datetime as dt
import io
from typing import Any
from unittest.mock import patch

import pytest
from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from pypdf import PdfReader
from rest_framework.test import APIClient

from apps.cv import models
from apps.cv.models import MediaAsset
from apps.cv.tests.factories import (
    CertificateFactory,
    EducationFactory,
    ExperienceFactory,
    PersonFactory,
    ProjectFactory,
    SkillCategoryFactory,
    SkillFactory,
    SocialLinkFactory,
    TechnologyFactory,
)

User = get_user_model()
pytestmark = pytest.mark.django_db

_FAKE_PDF = b"%PDF-fake"


@pytest.fixture()
def admin_client() -> APIClient:
    user = User.objects.create_user(username="admin", password="x", is_staff=True)
    client = APIClient()
    client.force_authenticate(user=user)
    return client


@pytest.fixture()
def _populated_person():
    person = PersonFactory()
    tech = TechnologyFactory(slug="python", name="Python")
    cat = SkillCategoryFactory(slug="backend", name="Backend")
    skill = SkillFactory(category=cat)
    skill.technologies.add(tech)
    SkillFactory(category=cat, level=5)
    SkillFactory(category=cat, level=1)
    exp = ExperienceFactory(person=person)
    exp.technologies.add(tech)
    EducationFactory(person=person)
    CertificateFactory(person=person)
    SocialLinkFactory(person=person)
    return person


class TestPermissions:
    def test_anon_forbidden(self, api_client: APIClient, _populated_person) -> None:
        resp = api_client.get("/api/cv/pdf/?lang=en")
        assert resp.status_code == 403

    def test_non_staff_forbidden(self, api_client: APIClient, _populated_person) -> None:
        user = User.objects.create_user(username="plain", password="x")
        api_client.force_authenticate(user=user)
        resp = api_client.get("/api/cv/pdf/?lang=en")
        assert resp.status_code == 403


class TestPdfRendering:
    def test_returns_pdf_with_published_person(
        self, admin_client: APIClient, _populated_person
    ) -> None:
        resp = admin_client.get("/api/cv/pdf/?lang=en")
        assert resp.status_code == 200
        assert resp["Content-Type"] == "application/pdf"
        assert resp.content[:4] == b"%PDF"
        assert 'filename="' in resp["Content-Disposition"]
        assert "_CV_EN.pdf" in resp["Content-Disposition"]

    def test_filename_uses_person_name(self, admin_client: APIClient, _populated_person) -> None:
        resp = admin_client.get("/api/cv/pdf/?lang=de")
        assert _populated_person.first_name in resp["Content-Disposition"]
        assert _populated_person.last_name in resp["Content-Disposition"]
        assert "_CV_DE.pdf" in resp["Content-Disposition"]

    def test_defaults_to_en(self, admin_client: APIClient, _populated_person) -> None:
        resp = admin_client.get("/api/cv/pdf/")
        assert resp.status_code == 200
        assert "_CV_EN.pdf" in resp["Content-Disposition"]

    def test_invalid_lang_returns_400(self, admin_client: APIClient, _populated_person) -> None:
        resp = admin_client.get("/api/cv/pdf/?lang=fr")
        assert resp.status_code == 400

    def test_returns_404_when_no_published_person(self, admin_client: APIClient) -> None:
        resp = admin_client.get("/api/cv/pdf/?lang=en")
        assert resp.status_code == 404

    def test_skips_unpublished_person(self, admin_client: APIClient) -> None:
        PersonFactory(is_published=False)
        resp = admin_client.get("/api/cv/pdf/?lang=en")
        assert resp.status_code == 404


class TestRenderWrapper:
    def test_render_pdf_wrapper_called_with_metadata(
        self, admin_client: APIClient, _populated_person
    ) -> None:
        with patch("apps.exports.views._render_pdf", return_value=_FAKE_PDF) as mock_render:
            admin_client.get("/api/cv/pdf/?lang=en")
        mock_render.assert_called_once()
        kwargs = mock_render.call_args.kwargs
        assert _populated_person.full_name in kwargs["title"]
        assert kwargs["author"] == _populated_person.full_name

    def test_base_url_param_flows_into_html(
        self, admin_client: APIClient, _populated_person
    ) -> None:
        base_url = "https://cv.example.test/"
        with patch("apps.exports.views._render_pdf", return_value=_FAKE_PDF) as mock_render:
            resp = admin_client.get(f"/api/cv/pdf/?lang=en&base_url={base_url}")
        assert resp.status_code == 200
        html = mock_render.call_args.args[0]
        assert "cv.example.test" in html  # shown as web address


class TestShowInPdf:
    def test_hidden_skill_excluded_from_html(
        self, admin_client: APIClient, _populated_person
    ) -> None:
        cat = SkillCategoryFactory(slug="pdf-mixed", name="Mixed")
        SkillFactory(category=cat, name="Visible skill", show_in_pdf=True)
        SkillFactory(category=cat, name="Hidden skill", show_in_pdf=False)
        with patch("apps.exports.views._render_pdf", return_value=_FAKE_PDF) as mock_render:
            resp = admin_client.get("/api/cv/pdf/?lang=en")
        assert resp.status_code == 200
        html = mock_render.call_args.args[0]
        assert "Visible skill" in html
        assert "Hidden skill" not in html

    def test_category_with_only_hidden_skills_dropped(
        self, admin_client: APIClient, _populated_person
    ) -> None:
        cat = SkillCategoryFactory(slug="pdf-hidden", name="All hidden category")
        SkillFactory(category=cat, name="Invisible", show_in_pdf=False)
        with patch("apps.exports.views._render_pdf", return_value=_FAKE_PDF) as mock_render:
            resp = admin_client.get("/api/cv/pdf/?lang=en")
        assert resp.status_code == 200
        html = mock_render.call_args.args[0]
        assert "All hidden category" not in html


class TestSkillTechnologies:
    """Proficiency-tier skills render their technologies grouped on one row."""

    def test_tier_technologies_grouped_on_one_row(
        self, admin_client: APIClient, _populated_person
    ) -> None:
        cat = SkillCategoryFactory(slug="pdf-tiers", name="Tiered")
        tier = SkillFactory(category=cat, name="Production use / Expert level", level=5)
        tier.technologies.add(TechnologyFactory(slug="duckdb", name="DuckDB"))
        tier.technologies.add(TechnologyFactory(slug="pyspark", name="PySpark"))
        with patch("apps.exports.views._render_pdf", return_value=_FAKE_PDF) as mock_render:
            resp = admin_client.get("/api/cv/pdf/?lang=en")
        assert resp.status_code == 200
        html = mock_render.call_args.args[0]
        assert "DuckDB, PySpark" in html
        assert html.count("DuckDB") == 1
        assert "Production use / Expert level" not in html

    def test_skill_without_technologies_renders_own_name(
        self, admin_client: APIClient, _populated_person
    ) -> None:
        cat = SkillCategoryFactory(slug="pdf-langs", name="Languages")
        SkillFactory(category=cat, name="German — native (C2)", level=5)
        with patch("apps.exports.views._render_pdf", return_value=_FAKE_PDF) as mock_render:
            resp = admin_client.get("/api/cv/pdf/?lang=en")
        assert resp.status_code == 200
        html = mock_render.call_args.args[0]
        assert "German" in html
        assert "native" not in html  # the level note after the dash is cut

    def test_hidden_tier_hides_its_technologies(
        self, admin_client: APIClient, _populated_person
    ) -> None:
        cat = SkillCategoryFactory(slug="pdf-hidden-tier", name="Hidden tier cat")
        tier = SkillFactory(category=cat, name="First exposure", level=1, show_in_pdf=False)
        tier.technologies.add(TechnologyFactory(slug="flutter", name="Flutter"))
        with patch("apps.exports.views._render_pdf", return_value=_FAKE_PDF) as mock_render:
            resp = admin_client.get("/api/cv/pdf/?lang=en")
        assert resp.status_code == 200
        html = mock_render.call_args.args[0]
        assert "Flutter" not in html


class TestDesignParams:
    def test_invalid_design_returns_400(self, admin_client: APIClient, _populated_person) -> None:
        assert admin_client.get("/api/cv/pdf/?design=x").status_code == 400

    def test_invalid_palette_returns_400(self, admin_client: APIClient, _populated_person) -> None:
        assert admin_client.get("/api/cv/pdf/?palette=nope").status_code == 400

    @pytest.mark.parametrize("design", ["a", "b"])
    @pytest.mark.parametrize("lang", ["de", "en"])
    def test_every_design_is_one_page(
        self, admin_client: APIClient, _populated_person, design: str, lang: str
    ) -> None:
        resp = admin_client.get(f"/api/cv/pdf/?lang={lang}&design={design}&palette=Mint")
        assert resp.status_code == 200
        assert len(PdfReader(io.BytesIO(resp.content)).pages) == 1

    def test_photo_file_is_embedded(
        self, admin_client: APIClient, _populated_person, settings, tmp_path
    ) -> None:
        settings.MEDIA_ROOT = tmp_path
        asset = MediaAsset.objects.create(file=ContentFile(b"x", name="p.jpg"), kind="image")
        _populated_person.photo = asset
        _populated_person.save()
        with patch("apps.exports.views._render_pdf", return_value=_FAKE_PDF) as mock_render:
            admin_client.get("/api/cv/pdf/?lang=en")
        assert f"file://{asset.file.path}" in mock_render.call_args.args[0]

    def test_invalid_variant_returns_400(self, admin_client: APIClient, _populated_person) -> None:
        assert admin_client.get("/api/cv/pdf/?variant=x").status_code == 400

    def test_full_variant_renders_pdf_with_suffix(
        self, admin_client: APIClient, _populated_person
    ) -> None:
        resp = admin_client.get("/api/cv/pdf/?lang=de&variant=full")
        assert resp.status_code == 200
        assert "_CV_DE_full.pdf" in resp["Content-Disposition"]
        assert len(PdfReader(io.BytesIO(resp.content)).pages) >= 1

    def test_options_lists_palettes_and_projects(
        self, admin_client: APIClient, _populated_person
    ) -> None:
        ProjectFactory(person=_populated_person, slug="p-one", name="One", show_in_pdf=True)
        data = admin_client.get("/api/cv/pdf/options/").json()
        assert data["default_palette"] in data["palettes"]
        assert {"slug": "p-one", "name": "One", "show_in_pdf": True} in data["projects"]

    def test_options_without_person_has_no_projects(self, admin_client: APIClient) -> None:
        assert admin_client.get("/api/cv/pdf/options/").json()["projects"] == []

    def test_options_requires_staff(self, client: APIClient) -> None:
        assert client.get("/api/cv/pdf/options/").status_code in (401, 403)

    def test_projects_param_selects_projects(
        self, admin_client: APIClient, _populated_person
    ) -> None:
        ProjectFactory(person=_populated_person, slug="p-one", show_in_pdf=False)
        resp = admin_client.get("/api/cv/pdf/?variant=full&projects=p-one")
        assert resp.status_code == 200
        empty = admin_client.get("/api/cv/pdf/?variant=full&projects=")
        assert empty.status_code == 200

    def test_projects_param_rejects_unknown_slug(
        self, admin_client: APIClient, _populated_person
    ) -> None:
        resp = admin_client.get("/api/cv/pdf/?variant=full&projects=nope")
        assert resp.status_code == 400

    def test_projects_param_rejected_for_onepager(
        self, admin_client: APIClient, _populated_person
    ) -> None:
        ProjectFactory(person=_populated_person, slug="p-one")
        resp = admin_client.get("/api/cv/pdf/?projects=p-one")
        assert resp.status_code == 400

    def test_full_variant_rejects_design_b(
        self, admin_client: APIClient, _populated_person
    ) -> None:
        assert admin_client.get("/api/cv/pdf/?design=b&variant=full").status_code == 400


class TestChapterProjects:
    """Migrated person: slugs come from ``Chapter.slug``, legacy ``Project`` is not read."""

    def _chapters(self, person: Any) -> None:
        kw: dict[str, Any] = {"person": person, "start": dt.date(2024, 1, 1)}
        models.Chapter.objects.create(kind="work", title="Job", **kw)
        models.Chapter.objects.create(
            kind="project", title="Tool", slug="tool-x", show_in_pdf=True, order=0, **kw
        )
        models.Chapter.objects.create(kind="project", title="Second", order=1, **kw)
        models.Chapter.objects.create(
            kind="project", title="Hidden", visibility="private", order=2, **kw
        )
        models.Chapter.objects.create(
            kind="project", title="Off", is_published=False, order=3, **kw
        )
        ProjectFactory(person=person, slug="legacy-only", name="Legacy")

    def test_options_list_chapter_slugs(self, admin_client: APIClient, _populated_person) -> None:
        self._chapters(_populated_person)
        projects = admin_client.get("/api/cv/pdf/options/").json()["projects"]
        assert projects == [
            {"slug": "tool-x", "name": "Tool", "show_in_pdf": True},
            {"slug": "second", "name": "Second", "show_in_pdf": False},
        ]

    def test_projects_param_uses_chapter_slugs(
        self, admin_client: APIClient, _populated_person
    ) -> None:
        self._chapters(_populated_person)
        assert admin_client.get("/api/cv/pdf/?variant=full&projects=tool-x").status_code == 200
        for slug in ("legacy-only", "hidden", "off"):
            resp = admin_client.get(f"/api/cv/pdf/?variant=full&projects={slug}")
            assert resp.status_code == 400
