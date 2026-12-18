"""PDF content rules: links, nested lists, no static education line, certificate heading."""

from __future__ import annotations

from datetime import date

import pytest

from apps.cv.tests.factories import (
    CertificateFactory,
    ChapterFactory,
    EducationChapterFactory,
    PersonFactory,
)
from apps.exports import cv_design

pytestmark = pytest.mark.django_db

TODAY = date(2026, 12, 4)
COLORS = cv_design.tokens(cv_design.palettes()[cv_design.DEFAULT_PALETTE])


class TestLinks:
    def test_markdown_link_becomes_an_anchor(self) -> None:
        (point,) = cv_design._points(
            "- Siehe [die Arbeit](https://example.test/a_b) hier", full=True
        )
        assert point == 'Siehe <a href="https://example.test/a_b">die Arbeit</a> hier'
        assert cv_design.text_of(point) == "Siehe die Arbeit hier"

    def test_mailto_is_allowed_other_schemes_are_reduced_to_text(self) -> None:
        points = cv_design._points(
            "- [Mail](mailto:a@example.test)\n- [Bad](javascript:alert(1))\n- [Rel](/x)", full=True
        )
        assert points[0] == '<a href="mailto:a@example.test">Mail</a>'
        assert points[1] == "Bad"
        assert points[2] == "Rel"

    def test_text_is_escaped(self) -> None:
        (point,) = cv_design._points("- <b>x</b> & [y<](https://e.test/?a=1&b=2)", full=True)
        assert point == '&lt;b&gt;x&lt;/b&gt; &amp; <a href="https://e.test/?a=1&amp;b=2">y&lt;</a>'
        assert cv_design.text_of(point) == "<b>x</b> & y<"

    def test_url_with_parentheses(self) -> None:
        (point,) = cv_design._points("[W](https://e.test/a_(b))", full=True)
        assert point == '<a href="https://e.test/a_(b)">W</a>'

    def test_clipped_line_keeps_the_link_in_the_kept_part(self) -> None:
        line = "- Siehe [Link](https://e.test/) und danach folgt ein sehr langer Text " * 3
        (point,) = cv_design._points(line, limit=1)
        assert '<a href="https://e.test/">Link</a>' in point
        assert point.endswith("…")
        assert len(cv_design.text_of(point)) <= cv_design.MAX_POINT_CHARS + 1

    def test_clip_inside_a_link_cuts_its_text(self) -> None:
        label = "wort " * 40
        (point,) = cv_design._points(f"[{label}](https://e.test/)", limit=1)
        assert point.startswith('<a href="https://e.test/">wort')
        assert point.endswith("…")

    def test_clip_at_a_sentence_end_adds_no_ellipsis(self) -> None:
        text = "- Erster [Satz](https://e.test/) ist lang genug hier. " + "Zweiter " * 20
        (point,) = cv_design._points(text, limit=1)
        assert point.endswith("hier.")

    def test_summary_shows_the_link_text_only(self) -> None:
        person = PersonFactory(summary="Ich schrieb [einen Text](https://e.test/) dazu.")
        data = cv_design.build(
            person,
            "en",
            colors=COLORS,
            public_url="https://cv.example.test/",
            photo_path=None,
            today=TODAY,
        )
        assert data.summary == "Ich schrieb einen Text dazu."


class TestNestedLists:
    def test_plain_heading_with_flat_items(self) -> None:
        text = "Modules: \n- Software (Java)\n- Data Analysis (R)\n- Thesis: a [study](https://e.test/)"
        (point,) = cv_design._points(text, full=True)
        assert point == (
            "Modules: Software (Java); Data Analysis (R); "
            'Thesis: a <a href="https://e.test/">study</a>'
        )

    def test_indented_sub_list_under_a_list_item(self) -> None:
        text = "- Focus:\n  - one\n  - two\n- Other point"
        assert cv_design._points(text, full=True) == ("Focus: one; two", "Other point")

    def test_heading_without_items_stays(self) -> None:
        assert cv_design._points("- Focus:\n- Other", full=True) == ("Focus:", "Other")

    def test_one_pager_note_has_the_items_not_a_lone_heading(self) -> None:
        person = PersonFactory()
        EducationChapterFactory(person=person, details="Modules:\n- Alpha\n- Beta")
        data = cv_design.build(
            person,
            "en",
            colors=COLORS,
            public_url="https://cv.example.test/",
            photo_path=None,
            today=TODAY,
        )
        assert data.education[0].note == "Modules: Alpha; Beta"


class TestStaticLinesGone:
    def test_extras_have_no_education_line(self) -> None:
        for lang in ("de", "en"):
            assert "other_education" not in cv_design.extras()[lang]
        assert not hasattr(
            cv_design.build(
                PersonFactory(),
                "en",
                colors=COLORS,
                public_url="https://cv.example.test/",
                photo_path=None,
                today=TODAY,
            ),
            "other_education",
        )

    @pytest.mark.parametrize("design", ["a", "b"])
    def test_certificate_heading_only_with_a_certificate(self, design: str) -> None:
        person = PersonFactory()
        ChapterFactory(person=person)

        def html() -> str:
            data = cv_design.build(
                person,
                "de",
                colors=COLORS,
                public_url="https://cv.example.test/",
                photo_path=None,
                today=TODAY,
            )
            return cv_design.render_html(design, data, COLORS, today=TODAY)

        assert "Zertifikat" not in html()
        CertificateFactory(person=person, issue_date=date(2023, 5, 1))
        assert "Zertifikat" in html()
