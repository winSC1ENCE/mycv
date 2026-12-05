"""Tests for the admin README PDF export endpoint."""

from __future__ import annotations

from unittest.mock import patch

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from apps.cv.tests.factories import AccessKeyFactory, PersonFactory, ReadmeFactory
from apps.exports.readme import render_readme_body

User = get_user_model()
pytestmark = pytest.mark.django_db

_FAKE_PDF = b"%PDF-fake"


@pytest.fixture()
def admin_client() -> APIClient:
    user = User.objects.create_user(username="admin", password="x", is_staff=True)
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def _url(pk: int) -> str:
    return f"/api/admin/readmes/{pk}/pdf/"


class TestPermissionsAndValidation:
    def test_anon_forbidden(self, api_client: APIClient) -> None:
        readme = ReadmeFactory()
        resp = api_client.post(_url(readme.pk), {"lang": "en"}, format="json")
        assert resp.status_code == 403

    def test_invalid_lang_400(self, admin_client: APIClient) -> None:
        readme = ReadmeFactory()
        resp = admin_client.post(_url(readme.pk), {"lang": "fr"}, format="json")
        assert resp.status_code == 400

    def test_svgs_must_be_list(self, admin_client: APIClient) -> None:
        readme = ReadmeFactory()
        resp = admin_client.post(_url(readme.pk), {"svgs": "nope"}, format="json")
        assert resp.status_code == 400

    def test_invalid_doc_400(self, admin_client: APIClient) -> None:
        readme = ReadmeFactory()
        resp = admin_client.post(_url(readme.pk), {"doc": "cover"}, format="json")
        assert resp.status_code == 400

    def test_include_readme_requires_letter_doc_400(self, admin_client: APIClient) -> None:
        readme = ReadmeFactory()
        resp = admin_client.post(
            _url(readme.pk), {"doc": "readme", "include_readme": True}, format="json"
        )
        assert resp.status_code == 400

    def test_readme_svgs_must_be_list(self, admin_client: APIClient) -> None:
        readme = ReadmeFactory()
        resp = admin_client.post(_url(readme.pk), {"readme_svgs": "nope"}, format="json")
        assert resp.status_code == 400

    def test_missing_readme_404(self, admin_client: APIClient) -> None:
        resp = admin_client.post(_url(9999), {"lang": "en"}, format="json")
        assert resp.status_code == 404


class TestPdfRendering:
    def test_basic_pdf_stream(self, admin_client: APIClient) -> None:
        readme = ReadmeFactory(name="ACME GmbH")
        with patch("apps.exports.readme._render_pdf", return_value=_FAKE_PDF):
            resp = admin_client.post(_url(readme.pk), {}, format="json")  # lang/svgs default
        assert resp.status_code == 200
        assert resp["Content-Type"] == "application/pdf"
        assert resp.content == _FAKE_PDF
        assert 'filename="acme-gmbh.pdf"' in resp["Content-Disposition"]

    def test_de_uses_german_body(self, admin_client: APIClient) -> None:
        readme = ReadmeFactory(content="English here", content_de="Deutsch hier")
        with patch("apps.exports.readme._render_pdf", return_value=_FAKE_PDF) as render:
            admin_client.post(_url(readme.pk), {"lang": "de"}, format="json")
        html = render.call_args.args[0]
        assert "Deutsch hier" in html
        assert "English here" not in html

    def test_de_falls_back_to_english_when_empty(self, admin_client: APIClient) -> None:
        readme = ReadmeFactory(content="Only English", content_de="")
        with patch("apps.exports.readme._render_pdf", return_value=_FAKE_PDF) as render:
            admin_client.post(_url(readme.pk), {"lang": "de"}, format="json")
        assert "Only English" in render.call_args.args[0]

    def test_mermaid_block_replaced_with_svg(self, admin_client: APIClient) -> None:
        readme = ReadmeFactory(content="```mermaid\nflowchart TD\nA-->B\n```")
        with (
            patch("apps.exports.readme._render_pdf", return_value=_FAKE_PDF) as render,
            patch("apps.exports.readme._page_count", return_value=1),
        ):
            admin_client.post(
                _url(readme.pk),
                {"svgs": ["<svg>DIAGRAM</svg>"]},
                format="json",
            )
        html = render.call_args.args[0]
        assert "<svg>DIAGRAM</svg>" in html
        assert "language-mermaid" not in html

    def test_mermaid_block_kept_when_no_svg(self, admin_client: APIClient) -> None:
        readme = ReadmeFactory(content="```mermaid\nflowchart TD\nA-->B\n```")
        with patch("apps.exports.readme._render_pdf", return_value=_FAKE_PDF) as render:
            admin_client.post(_url(readme.pk), {"svgs": []}, format="json")
        assert "language-mermaid" in render.call_args.args[0]

    def test_placeholders_substituted(self, admin_client: APIClient) -> None:
        person = PersonFactory(is_published=True)
        key = AccessKeyFactory(person=person)
        readme = ReadmeFactory(
            person=person,
            access_key=key,
            content="Open {{access_url}} until {{expires_at}} — {{version}} / {{updated}}",
            version="v3.1.4",
        )
        with patch("apps.exports.readme._render_pdf", return_value=_FAKE_PDF) as render:
            admin_client.post(_url(readme.pk), {"lang": "en"}, format="json")
        html = render.call_args.args[0]
        assert "{{access_url}}" not in html
        assert f"?key={key.token}" in html
        assert "v3.1.4" in html
        # access URL renders as a clickable anchor, not bare text
        assert "<a " in html
        assert f'href="http://testserver/?key={key.token}"' in html

    def test_badges_token_renders_chips_and_header_shows_name(
        self, admin_client: APIClient
    ) -> None:
        readme = ReadmeFactory(
            name="ACME GmbH",
            version="v4.2.0",
            content="# My Manual Title\n\n{{badges}}\n\nbody",
        )
        with patch("apps.exports.readme._render_pdf", return_value=_FAKE_PDF) as render:
            admin_client.post(_url(readme.pk), {"lang": "en"}, format="json")
        html = render.call_args.args[0]
        assert "{{badges}}" not in html
        assert "rm-badge" in html
        assert "v4.2.0" in html  # version chip value
        assert "<h1>My Manual Title</h1>" in html  # author's heading stays in the body
        # the corporate header band carries the name, distinct from the body heading
        assert '<h1 class="doc-head__title">ACME GmbH</h1>' in html
        assert 'class="doc-head__kicker">README<' in html

    def test_letter_renders_corporate_header_with_letter_kicker(
        self, admin_client: APIClient
    ) -> None:
        readme = ReadmeFactory(name="ACME GmbH", letter_content="Dear team")
        with patch("apps.exports.readme._render_pdf", return_value=_FAKE_PDF) as render:
            admin_client.post(_url(readme.pk), {"doc": "letter"}, format="json")
        html = render.call_args.args[0]
        assert '<h1 class="doc-head__title">ACME GmbH</h1>' in html
        assert 'class="doc-head__kicker">Motivation Letter<' in html

    def test_letter_kicker_is_german_for_lang_de(self, admin_client: APIClient) -> None:
        readme = ReadmeFactory(name="ACME GmbH", letter_content="Guten Tag")
        with patch("apps.exports.readme._render_pdf", return_value=_FAKE_PDF) as render:
            admin_client.post(_url(readme.pk), {"doc": "letter", "lang": "de"}, format="json")
        assert 'class="doc-head__kicker">Motivationsschreiben<' in render.call_args.args[0]

    def test_base_url_override(self, admin_client: APIClient) -> None:
        person = PersonFactory(is_published=True)
        key = AccessKeyFactory(person=person)
        readme = ReadmeFactory(person=person, access_key=key, content="Open {{access_url}}")
        with patch("apps.exports.readme._render_pdf", return_value=_FAKE_PDF) as render:
            admin_client.post(
                _url(readme.pk),
                {"lang": "en", "base_url": "https://cv.example.com/"},
                format="json",
            )
        html = render.call_args.args[0]
        assert f'href="https://cv.example.com/?key={key.token}"' in html
        assert "testserver" not in html


class TestLetterPdf:
    def test_letter_renders_reference_badge_and_letter_body(self, admin_client: APIClient) -> None:
        readme = ReadmeFactory(
            name="ACME GmbH",
            content="# README body",
            letter_reference="JOB-2026-042",
            letter_content="# Motivation\n\n{{badges}}\n\nDear team",
        )
        with patch("apps.exports.readme._render_pdf", return_value=_FAKE_PDF) as render:
            resp = admin_client.post(_url(readme.pk), {"doc": "letter"}, format="json")
        html = render.call_args.args[0]
        assert "Dear team" in html  # letter body, not the README body
        assert "README body" not in html
        assert "JOB-2026-042" in html  # reference chip value
        assert ">reference<" in html  # reference chip key label
        assert 'filename="acme-gmbh-letter.pdf"' in resp["Content-Disposition"]

    def test_letter_de_uses_german_letter_body(self, admin_client: APIClient) -> None:
        readme = ReadmeFactory(
            letter_content="English letter",
            letter_content_de="Deutscher Brief",
        )
        with patch("apps.exports.readme._render_pdf", return_value=_FAKE_PDF) as render:
            admin_client.post(_url(readme.pk), {"doc": "letter", "lang": "de"}, format="json")
        html = render.call_args.args[0]
        assert "Deutscher Brief" in html
        assert "English letter" not in html


class TestOnePageFit:
    """READMEs must fit on one page: diagrams shrink stepwise until they do."""

    _SVGS = ["<svg>DIAGRAM</svg>"]

    def _readme(self):
        return ReadmeFactory(content="```mermaid\nflowchart TD\nA-->B\n```")

    def test_shrinks_diagram_until_one_page(self, admin_client: APIClient) -> None:
        readme = self._readme()
        with (
            patch("apps.exports.readme._render_pdf", return_value=_FAKE_PDF) as render,
            patch("apps.exports.readme._page_count", side_effect=[2, 1]) as count,
        ):
            resp = admin_client.post(_url(readme.pk), {"svgs": self._SVGS}, format="json")
        assert resp.status_code == 200
        assert render.call_count == 2
        assert "max-height" not in render.call_args_list[0].args[0]
        assert "max-height: 150mm" in render.call_args_list[1].args[0]
        assert count.call_count == 2

    def test_ladder_exhausted_returns_smallest_render(self, admin_client: APIClient) -> None:
        readme = self._readme()
        with (
            patch("apps.exports.readme._render_pdf", return_value=_FAKE_PDF) as render,
            patch("apps.exports.readme._page_count", return_value=2),
        ):
            resp = admin_client.post(_url(readme.pk), {"svgs": self._SVGS}, format="json")
        assert resp.status_code == 200
        assert render.call_count == 5  # initial render + all four ladder steps
        assert "max-height: 50mm" in render.call_args_list[-1].args[0]

    def test_one_page_needs_single_render(self, admin_client: APIClient) -> None:
        readme = self._readme()
        with (
            patch("apps.exports.readme._render_pdf", return_value=_FAKE_PDF) as render,
            patch("apps.exports.readme._page_count", return_value=1),
        ):
            admin_client.post(_url(readme.pk), {"svgs": self._SVGS}, format="json")
        assert render.call_count == 1

    def test_no_diagrams_skips_fit_loop(self, admin_client: APIClient) -> None:
        readme = ReadmeFactory(content="just text")
        with (
            patch("apps.exports.readme._render_pdf", return_value=_FAKE_PDF) as render,
            patch("apps.exports.readme._page_count") as count,
        ):
            admin_client.post(_url(readme.pk), {"svgs": []}, format="json")
        assert render.call_count == 1
        count.assert_not_called()

    def test_letter_skips_fit_loop(self, admin_client: APIClient) -> None:
        readme = ReadmeFactory(letter_content="Dear team")
        with (
            patch("apps.exports.readme._render_pdf", return_value=_FAKE_PDF) as render,
            patch("apps.exports.readme._page_count") as count,
        ):
            admin_client.post(_url(readme.pk), {"doc": "letter", "svgs": self._SVGS}, format="json")
        assert render.call_count == 1
        count.assert_not_called()

    def test_page_count_reads_real_pdf(self) -> None:
        import io

        from pypdf import PdfWriter

        from apps.exports.readme import _page_count

        writer = PdfWriter()
        writer.add_blank_page(width=100, height=100)
        writer.add_blank_page(width=100, height=100)
        buf = io.BytesIO()
        writer.write(buf)
        assert _page_count(buf.getvalue()) == 2


class TestLetterBlankLines:
    """Extra blank lines in a letter survive as ``&nbsp;`` paragraphs."""

    def test_blank_line_runs_become_nbsp_paragraphs(self) -> None:
        readme = ReadmeFactory(letter_content="Street 1\n\n\n\nCity")
        out = render_readme_body(readme, "en", "http://x/", doc="letter")
        assert out == "Street 1\n\n&nbsp;\n\n&nbsp;\n\nCity"

    def test_single_paragraph_break_untouched(self) -> None:
        readme = ReadmeFactory(letter_content="a\n\nb")
        assert render_readme_body(readme, "en", "http://x/", doc="letter") == "a\n\nb"

    def test_fenced_code_untouched(self) -> None:
        readme = ReadmeFactory(letter_content="a\n\n```\nx\n\n\n\ny\n```\n\n\n\nb")
        out = render_readme_body(readme, "en", "http://x/", doc="letter")
        assert "```\nx\n\n\n\ny\n```" in out
        assert out.endswith("```\n\n&nbsp;\n\n&nbsp;\n\nb")

    def test_readme_doc_unaffected(self) -> None:
        readme = ReadmeFactory(content="a\n\n\n\nb")
        assert render_readme_body(readme, "en", "http://x/") == "a\n\n\n\nb"

    def test_letter_pdf_renders_spacing_paragraphs(self, admin_client: APIClient) -> None:
        readme = ReadmeFactory(letter_content="Street 1\n\n\n\nBern")
        with patch("apps.exports.readme._render_pdf", return_value=_FAKE_PDF) as render:
            admin_client.post(_url(readme.pk), {"doc": "letter"}, format="json")
        html = render.call_args.args[0]
        assert "<p>&nbsp;</p>" in html or "<p>\xa0</p>" in html


class TestCombinedReadmeAndLetter:
    """``include_readme`` renders the README and Letter as ONE document (one

    WeasyPrint call), so the page counter in the footer stays continuous
    across both parts instead of each part restarting its own count.
    """

    def test_merges_readme_before_letter_as_one_document(self, admin_client: APIClient) -> None:
        readme = ReadmeFactory(
            name="ACME GmbH", content="README body", letter_content="Letter body"
        )
        with patch("apps.exports.readme._render_pdf", return_value=_FAKE_PDF) as render:
            resp = admin_client.post(
                _url(readme.pk), {"doc": "letter", "include_readme": True}, format="json"
            )
        assert resp.status_code == 200
        # No diagrams to fit, so this is a single combined render — not two
        # separate documents stitched together afterward.
        assert render.call_count == 1
        html = render.call_args.args[0]
        assert '<section class="doc-section doc-section--readme">' in html
        assert 'doc-section--break">' in html
        assert "README body" in html
        assert "Letter body" in html
        assert html.index("README body") < html.index("Letter body")
        assert 'filename="acme-gmbh-letter-with-readme.pdf"' in resp["Content-Disposition"]

    def test_omitted_flag_renders_letter_only(self, admin_client: APIClient) -> None:
        readme = ReadmeFactory(letter_content="Letter body")
        with patch("apps.exports.readme._render_pdf", return_value=_FAKE_PDF) as render:
            resp = admin_client.post(_url(readme.pk), {"doc": "letter"}, format="json")
        assert render.call_count == 1
        assert "<section" not in render.call_args.args[0]
        assert "with-readme" not in resp["Content-Disposition"]

    def test_readme_mermaid_uses_readme_svgs_not_letter_svgs(self, admin_client: APIClient) -> None:
        readme = ReadmeFactory(
            content="```mermaid\nflowchart TD\nA-->B\n```",
            letter_content="```mermaid\nflowchart TD\nC-->D\n```",
        )
        with (
            patch("apps.exports.readme._render_pdf", return_value=_FAKE_PDF) as render,
            patch("apps.exports.readme._page_count", return_value=1),
        ):
            admin_client.post(
                _url(readme.pk),
                {
                    "doc": "letter",
                    "include_readme": True,
                    "svgs": ["<svg>LETTER</svg>"],
                    "readme_svgs": ["<svg>README</svg>"],
                },
                format="json",
            )
        # First call is the standalone README-only render used to discover the
        # diagram-fit CSS; the last call is the final combined document.
        fit_check_html = render.call_args_list[0].args[0]
        combined_html = render.call_args_list[-1].args[0]
        assert "<svg>README</svg>" in fit_check_html
        assert "<svg>LETTER</svg>" not in fit_check_html
        assert "<svg>README</svg>" in combined_html
        assert "<svg>LETTER</svg>" in combined_html
        assert combined_html.index("<svg>README</svg>") < combined_html.index("<svg>LETTER</svg>")

    def test_readme_diagram_shrink_css_is_scoped_to_readme_section(
        self, admin_client: APIClient
    ) -> None:
        readme = ReadmeFactory(content="```mermaid\nflowchart TD\nA-->B\n```")
        with (
            patch("apps.exports.readme._render_pdf", return_value=_FAKE_PDF) as render,
            patch("apps.exports.readme._page_count", side_effect=[2, 1]),
        ):
            admin_client.post(
                _url(readme.pk),
                {"doc": "letter", "include_readme": True, "readme_svgs": ["<svg>D</svg>"]},
                format="json",
            )
        combined_html = render.call_args_list[-1].args[0]
        assert ".doc-section--readme .rm-body img" in combined_html


class TestRenderReadmeBodyHelper:
    def test_no_key_blanks_access_placeholders(self) -> None:
        readme = ReadmeFactory(
            access_key=None,
            content="A {{access_url}} B {{expires_at}} C {{version}}",
            version="v9",
        )
        out = render_readme_body(readme, "en", "http://x/")
        assert out == "A  B  C v9"

    def test_letter_doc_selects_letter_content(self) -> None:
        readme = ReadmeFactory(content="readme body", letter_content="letter body")
        assert render_readme_body(readme, "en", "http://x/", doc="letter") == "letter body"
