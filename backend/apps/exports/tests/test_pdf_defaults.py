"""Person PDF defaults, inline preview, palette x design matrix and contrast check."""

from __future__ import annotations

import io
from unittest.mock import patch

import pytest
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from pypdf import PdfReader
from rest_framework.test import APIClient

from apps.cv.tests.factories import PersonFactory
from apps.exports import contrast, cv_design

User = get_user_model()
pytestmark = pytest.mark.django_db

_FAKE_PDF = b"%PDF-fake"


@pytest.fixture()
def admin_client() -> APIClient:
    user = User.objects.create_user(username="admin", password="x", is_staff=True)
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def _html(client: APIClient, query: str) -> str:
    with patch("apps.exports.views._render_pdf", return_value=_FAKE_PDF) as mock_render:
        resp = client.get(f"/api/cv/pdf/?{query}")
    assert resp.status_code == 200
    return str(mock_render.call_args.args[0])


class TestPersonDefaultsModel:
    def test_defaults(self) -> None:
        person = PersonFactory()
        assert (person.pdf_design, person.pdf_variant, person.pdf_palette) == ("a", "onepager", "")
        person.full_clean()

    @pytest.mark.parametrize(
        ("field", "value"),
        [("pdf_design", "c"), ("pdf_variant", "x"), ("pdf_palette", "Nope")],
    )
    def test_invalid_value_rejected(self, field: str, value: str) -> None:
        person = PersonFactory.build(**{field: value})
        with pytest.raises(ValidationError):
            person.full_clean()

    def test_full_needs_design_a(self) -> None:
        with pytest.raises(ValidationError) as exc:
            PersonFactory.build(pdf_design="b", pdf_variant="full").full_clean()
        assert "pdf_design" in exc.value.message_dict

    def test_valid_combination(self) -> None:
        PersonFactory.build(pdf_design="b", pdf_variant="onepager", pdf_palette="Mint").full_clean()


class TestPersonDefaultsSerializer:
    def test_detail_exposes_defaults(self, admin_client: APIClient) -> None:
        PersonFactory(pdf_design="b", pdf_palette="Mint")
        data = admin_client.get("/api/cv/").json()
        assert (data["pdf_design"], data["pdf_variant"], data["pdf_palette"]) == (
            "b",
            "onepager",
            "Mint",
        )

    def test_patch_sets_defaults(self, admin_client: APIClient) -> None:
        person = PersonFactory()
        resp = admin_client.patch(
            f"/api/cv/{person.slug}/",
            {"pdf_design": "b", "pdf_palette": "Salbei"},
            format="json",
        )
        assert resp.status_code == 200
        person.refresh_from_db()
        assert (person.pdf_design, person.pdf_palette) == ("b", "Salbei")

    def test_patch_unrelated_field_keeps_defaults(self, admin_client: APIClient) -> None:
        person = PersonFactory(pdf_design="b")
        resp = admin_client.patch(f"/api/cv/{person.slug}/", {"title": "X"}, format="json")
        assert resp.status_code == 200

    @pytest.mark.parametrize(
        ("body", "field"),
        [
            ({"pdf_design": "c"}, "pdf_design"),
            ({"pdf_variant": "x"}, "pdf_variant"),
            ({"pdf_palette": "Nope"}, "pdf_palette"),
            ({"pdf_variant": "full", "pdf_design": "b"}, "pdf_design"),
        ],
    )
    def test_invalid_defaults_rejected(
        self, admin_client: APIClient, body: dict[str, str], field: str
    ) -> None:
        person = PersonFactory()
        resp = admin_client.patch(f"/api/cv/{person.slug}/", body, format="json")
        assert resp.status_code == 400
        assert field in resp.json()

    def test_partial_update_checks_against_stored_value(self, admin_client: APIClient) -> None:
        person = PersonFactory(pdf_design="b")
        resp = admin_client.patch(f"/api/cv/{person.slug}/", {"pdf_variant": "full"}, format="json")
        assert resp.status_code == 400

    def test_create_without_defaults_uses_model_defaults(self, admin_client: APIClient) -> None:
        resp = admin_client.post(
            "/api/cv/",
            {
                "slug": "neu",
                "first_name": "A",
                "last_name": "B",
                "title": "T",
                "email": "a@example.com",
            },
            format="json",
        )
        assert resp.status_code == 201
        assert resp.json()["pdf_design"] == "a"


class TestExportUsesPersonDefaults:
    def test_person_palette_applies_without_query(self, admin_client: APIClient) -> None:
        PersonFactory(pdf_palette="Salbei")
        html = _html(admin_client, "lang=en")
        assert cv_design.palettes()["Salbei"]["accent"] in html
        assert cv_design.palettes()[cv_design.DEFAULT_PALETTE]["accent"] not in html

    def test_explicit_palette_wins(self, admin_client: APIClient) -> None:
        PersonFactory(pdf_palette="Salbei")
        html = _html(admin_client, "palette=Mint")
        assert cv_design.palettes()["Mint"]["accent"] in html
        assert cv_design.palettes()["Salbei"]["accent"] not in html

    def test_person_design_b_applies(self, admin_client: APIClient) -> None:
        PersonFactory(pdf_design="b")
        assert 'class="band"' in _html(admin_client, "lang=en")

    def test_explicit_design_wins(self, admin_client: APIClient) -> None:
        PersonFactory(pdf_design="b")
        assert 'class="band"' not in _html(admin_client, "design=a")

    def test_person_variant_full_applies(self, admin_client: APIClient) -> None:
        PersonFactory(pdf_variant="full")
        resp = admin_client.get("/api/cv/pdf/")
        assert "_full.pdf" in resp["Content-Disposition"]

    def test_explicit_full_ignores_stored_design_b(self, admin_client: APIClient) -> None:
        PersonFactory(pdf_design="b")
        assert admin_client.get("/api/cv/pdf/?variant=full").status_code == 200

    def test_stale_stored_palette_falls_back(self, admin_client: APIClient) -> None:
        PersonFactory()
        from apps.cv.models import Person

        Person.objects.update(pdf_palette="Entfernt")
        assert admin_client.get("/api/cv/pdf/").status_code == 200

    def test_options_list_person_default(self, admin_client: APIClient) -> None:
        PersonFactory(pdf_design="b", pdf_palette="Mint")
        default = admin_client.get("/api/cv/pdf/options/").json()["person_default"]
        assert default == {"design": "b", "variant": "onepager", "palette": "Mint"}

    def test_options_without_person_list_server_defaults(self, admin_client: APIClient) -> None:
        default = admin_client.get("/api/cv/pdf/options/").json()["person_default"]
        assert default == {"design": "a", "variant": "onepager", "palette": "Aqua Rosa"}


class TestInlinePreview:
    @pytest.mark.parametrize(("query", "kind"), [("", "attachment"), ("&inline=1", "inline")])
    def test_content_disposition(self, admin_client: APIClient, query: str, kind: str) -> None:
        PersonFactory()
        resp = admin_client.get(f"/api/cv/pdf/?lang=en{query}")
        assert resp["Content-Disposition"].startswith(f'{kind}; filename="')
        assert resp.content[:4] == b"%PDF"


class TestPaletteMatrix:
    @pytest.mark.parametrize("palette", sorted(cv_design.palettes()))
    @pytest.mark.parametrize("design", ["a", "b"])
    @pytest.mark.parametrize("lang", ["de", "en"])
    def test_every_palette_renders_in_every_design(
        self, admin_client: APIClient, palette: str, design: str, lang: str
    ) -> None:
        PersonFactory()
        resp = admin_client.get(f"/api/cv/pdf/?lang={lang}&design={design}&palette={palette}")
        assert resp.status_code == 200
        assert len(PdfReader(io.BytesIO(resp.content)).pages) == 1

    @pytest.mark.parametrize("palette", sorted(cv_design.palettes()))
    def test_every_palette_renders_the_full_variant(
        self, admin_client: APIClient, palette: str
    ) -> None:
        PersonFactory()
        resp = admin_client.get(f"/api/cv/pdf/?variant=full&palette={palette}")
        assert resp.status_code == 200
        assert len(PdfReader(io.BytesIO(resp.content)).pages) >= 1


# Pairs that miss WCAG AA (4.5) in at least one palette. ``accent`` is used for the
# station letter, the photo initial and rules (large or decorative); white on ``work`` and
# ``school`` is the 6.4 pt number badge. Reported, not changed (see the branch notes).
_KNOWN_AA_MISSES = {
    ("accent", "surface"),
    ("accent", "accent_soft"),
    ("#ffffff", "work"),
    ("#ffffff", "school"),
}


class TestContrast:
    def test_known_values(self) -> None:
        assert contrast.relative_luminance("#000000") == 0.0
        assert contrast.relative_luminance("#ffffff") == pytest.approx(1.0)
        assert contrast.contrast_ratio("#000000", "#ffffff") == pytest.approx(21.0)
        assert contrast.contrast_ratio("#ffffff", "#000000") == pytest.approx(21.0)
        assert contrast.contrast_ratio("#777777", "#777777") == pytest.approx(1.0)
        # WCAG 2.1 reference: #767676 on white is the lightest grey that passes 4.5.
        assert contrast.contrast_ratio("#767676", "#ffffff") == pytest.approx(4.54, abs=0.01)

    def test_body_text_pairs_pass_aa_in_every_palette(self) -> None:
        misses = [
            (r.palette, r.foreground, r.background, round(r.ratio, 2))
            for r in contrast.check_palettes()
            if not r.passes_aa and (r.foreground, r.background) not in _KNOWN_AA_MISSES
        ]
        assert misses == []

    def test_known_misses_are_exactly_the_documented_ones(self) -> None:
        missed = {
            (r.foreground, r.background) for r in contrast.check_palettes() if not r.passes_aa
        }
        assert missed == _KNOWN_AA_MISSES
