"""Layout checks on the rendered one-pagers: one page, text inside the margins, no overlap.

Ported from the pilot script ``design/pdf/check.py``; boxes are WeasyPrint's, in px (96 dpi).
"""

from __future__ import annotations

from collections.abc import Iterator
from datetime import date
from pathlib import Path
from typing import Any

import pytest
from django.conf import settings
from weasyprint import HTML
from weasyprint.formatting_structure import boxes

from apps.cv.tests.factories import (
    ChapterFactory,
    EducationChapterFactory,
    PersonFactory,
    SkillCategoryFactory,
    SkillFactory,
)
from apps.exports import cv_design

pytestmark = pytest.mark.django_db

MM = 96 / 25.4
PAGE_W, PAGE_H = 210 * MM, 297 * MM
MIN_MARGIN = 3 * MM  # text closer than this to the sheet edge is a layout error
OVERLAP_W, OVERLAP_H = 2.0, 5.0  # px of shared area that counts as overlapping text


def _text_boxes(box: Any) -> Iterator[Any]:
    if isinstance(box, boxes.TextBox) and box.text.strip():
        yield box
    for child in getattr(box, "children", []):
        yield from _text_boxes(child)


def _rect(box: Any) -> tuple[float, float, float, float]:
    return box.position_x, box.position_y, box.position_x + box.width, box.position_y + box.height


LONG = (
    "Konzeption und Aufbau einer zentralen Datenplattform fuer Messdaten mit Pipelines, "
    "Qualitaetssicherung und Monitoring im produktiven Betrieb. Betreuung der Anwender."
)


# Long titles and organisations as they occur in a real CV (anonymised, same lengths).
REAL_JOBS = [
    (
        "Senior Data Engineer - Data-Platform Engineer",
        "Eidgenoessisches Institut fuer Metrologie METAS",
    ),
    ("Senior Data Platform Engineer", "Universitaetsspital Zuerich USZ"),
    ("Senior Data Engineer", "Bundesamt fuer Zoll und Grenzsicherheit BAZG"),
    ("Application Developer", "Spital Thun STS AG"),
    ("Software Engineer", "KPT Krankenkasse"),
    ("Application Developer", "Spital Thun STS AG"),
    ("Solution Developer", "CompuGroup Medical CGM"),
    ("Project Manager - Within a mandate", "ABB Schweiz AG"),
    ("Development Engineer", "Helveting"),
    ("Mountain sports advisor - Part-time", "Baechli Bergsport"),
]


def _render(
    design: str,
    lang: str,
    *,
    jobs: int = 3,
    schools: int = 1,
    fit: bool = False,
) -> Any:
    person = PersonFactory()
    cat = SkillCategoryFactory(slug="backend", name="Backend")
    for level in (1, 3, 5):
        SkillFactory(category=cat, level=level)
    for n in range(jobs):
        role, company = REAL_JOBS[n % len(REAL_JOBS)]
        ChapterFactory(
            person=person,
            title=role,
            title_de=role,
            organisation=company,
            start=date(2020 - n, 1, 1),
            end=date(2020 - n, 12, 31),
            details=LONG if jobs > 3 else "Kurz.",
            details_de=LONG if jobs > 3 else "Kurz.",
        )
    for n in range(schools):
        EducationChapterFactory(
            person=person,
            start=date(1990 - 3 * n, 1, 1),
            end=date(1992 - 3 * n, 12, 31),
            details=LONG,
            details_de=LONG,
        )
    colors = cv_design.tokens(cv_design.palettes()[cv_design.DEFAULT_PALETTE])
    today = date(2026, 12, 4)

    def make(max_points: int) -> cv_design.CvDesign:
        return cv_design.build(
            person,
            lang,
            colors=colors,
            public_url="https://cv.example.test/",
            photo_path=None,
            today=today,
            max_points=max_points,
        )

    if fit:
        html = cv_design.fit_onepager(
            make, design, colors, today=today, base_url=str(settings.BASE_DIR)
        )
    else:
        html = cv_design.render_html(
            design, make(cv_design.MAX_POINTS), colors, today=today, variant="onepager"
        )
    return HTML(string=html, base_url=str(Path(settings.BASE_DIR))).render()


@pytest.mark.parametrize("design", ["a", "b"])
@pytest.mark.parametrize("lang", ["de", "en"])
def test_onepager_layout(design: str, lang: str) -> None:
    doc = _render(design, lang)
    assert len(doc.pages) == 1
    texts = list(_text_boxes(doc.pages[0]._page_box))
    assert texts

    for box in texts:
        x0, y0, x1, y1 = _rect(box)
        assert x0 >= MIN_MARGIN and x1 <= PAGE_W - MIN_MARGIN, box.text
        assert y0 >= 0 and y1 <= PAGE_H - MIN_MARGIN, box.text

    for i, first in enumerate(texts):
        ax0, ay0, ax1, ay1 = _rect(first)
        for second in texts[i + 1 :]:
            bx0, by0, bx1, by1 = _rect(second)
            width = min(ax1, bx1) - max(ax0, bx0)
            height = min(ay1, by1) - max(ay0, by0)
            assert not (width > OVERLAP_W and height > OVERLAP_H), (first.text, second.text)


@pytest.mark.parametrize("lang", ["de", "en"])
def test_dense_cv_still_fits_one_page_without_overlap(lang: str) -> None:
    """Real CVs have a dozen jobs and several schools; the page must degrade, not overlap."""
    doc = _render("a", lang, jobs=11, schools=6, fit=True)
    assert len(doc.pages) == 1
    texts = list(_text_boxes(doc.pages[0]._page_box))
    for i, first in enumerate(texts):
        ax0, ay0, ax1, ay1 = _rect(first)
        for second in texts[i + 1 :]:
            bx0, by0, bx1, by1 = _rect(second)
            width = min(ax1, bx1) - max(ax0, bx0)
            height = min(ay1, by1) - max(ay0, by0)
            assert not (width > OVERLAP_W and height > OVERLAP_H), (first.text, second.text)
    assert max(_rect(box)[3] for box in texts) <= 287 * MM


class TestLayoutOk:
    BASE = str(settings.BASE_DIR)

    def test_accepts_a_simple_page(self) -> None:
        assert cv_design.layout_ok("<p>Hallo</p>", self.BASE)

    def test_rejects_more_than_one_page(self) -> None:
        html = '<div style="height:400mm">Eins</div><p>Zwei</p>'
        assert not cv_design.layout_ok(html, self.BASE)

    def test_rejects_text_below_the_bottom_margin(self) -> None:
        html = '<p style="position:absolute;top:293mm;left:20mm">Unten</p>'
        assert not cv_design.layout_ok(html, self.BASE)

    def test_rejects_a_line_running_under_the_side_column(self) -> None:
        html = (
            '<aside style="position:absolute;left:100mm;top:40mm;width:60mm"><p>Seite</p></aside>'
            '<p style="position:absolute;left:20mm;top:80mm;white-space:nowrap">'
            + "Sehr lange Zeile der Hauptspalte " * 6
            + "</p>"
        )
        assert not cv_design.layout_ok(html, self.BASE)

    def test_rejects_overlapping_text(self) -> None:
        html = (
            '<p style="position:absolute;top:50mm;left:20mm">Eins zwei drei</p>'
            '<p style="position:absolute;top:51mm;left:20mm">Vier fuenf sechs</p>'
        )
        assert not cv_design.layout_ok(html, self.BASE)

    def test_fit_returns_the_smallest_version_when_nothing_fits(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        sizes: list[int] = []
        person = PersonFactory()
        colors = cv_design.tokens(cv_design.palettes()[cv_design.DEFAULT_PALETTE])

        def make(max_points: int) -> cv_design.CvDesign:
            sizes.append(max_points)
            return cv_design.build(
                person,
                "en",
                colors=colors,
                public_url="https://cv.example.test/",
                photo_path=None,
                today=date(2026, 12, 4),
                max_points=max_points,
            )

        def never(*args: Any) -> bool:
            return False

        monkeypatch.setattr(cv_design, "layout_ok", never)
        cv_design.fit_onepager(make, "a", colors, today=date(2026, 12, 4), base_url=self.BASE)
        assert sizes == [2, 1, 2, 1, 0, 0]
        sizes.clear()
        cv_design.fit_onepager(make, "b", colors, today=date(2026, 12, 4), base_url=self.BASE)
        assert sizes == [2, 1, 0]  # design b has no compact entries

    def test_rejects_a_text_that_was_cut_off(self) -> None:
        html = "<p>Eins</p><p>Zwei</p>"
        assert cv_design.layout_ok(html, self.BASE, expected=("Eins", "Zwei"))
        assert not cv_design.layout_ok(html, self.BASE, expected=("Eins", "Drei"))

    def test_expected_texts_cover_entries_skills_and_certificate(self) -> None:
        person = PersonFactory()
        ChapterFactory(
            person=person,
            title="Boss",
            organisation="ACME",
            details="- [Eins](https://a.example) x",
        )
        EducationChapterFactory(
            person=person, title="Uni", organisation="ETH", details="Modules:\n- Alpha"
        )
        cat = SkillCategoryFactory(slug="backend", name="Backend")
        SkillFactory(category=cat, name="Rust")
        data = cv_design.build(
            person,
            "en",
            colors=cv_design.tokens(cv_design.palettes()[cv_design.DEFAULT_PALETTE]),
            public_url="https://cv.example.test/",
            photo_path=None,
            today=date(2026, 12, 4),
        )
        texts = cv_design.expected_texts(data)
        assert {"Boss", "ACME", "Eins x", "Uni", "ETH", "Modules: Alpha", "Rust"} <= set(texts)
        assert "" not in texts


@pytest.mark.parametrize("lang", ["de", "en"])
def test_long_entries_stay_left_of_the_side_column(lang: str) -> None:
    """Title, organisation and period of an entry must not run under the contact card."""
    doc = _render("a", lang, jobs=10, schools=6, fit=True)
    aside = next(cv_design._asides(doc.pages[0]._page_box))
    edge = aside.border_box_x()
    for box in _text_boxes(doc.pages[0]._page_box):
        x0, y0, x1, _ = _rect(box)
        if y0 >= aside.border_box_y() and x0 < edge - 1:
            assert x1 <= edge, box.text


@pytest.mark.parametrize("lang", ["de", "en"])
def test_design_b_keeps_every_job_when_the_column_is_full(lang: str) -> None:
    """A long left column lowers the bullet lines; it never drops the last jobs."""
    doc = _render("b", lang, jobs=10, schools=2, fit=True)
    shown = " ".join(b.text for b in _text_boxes(doc.pages[0]._page_box))
    for role, company in REAL_JOBS:
        assert role.split(" - ")[0] in shown
        assert company.split(" ")[0] in shown
    assert "Part-time" in shown  # the last job of the list
    assert max(_rect(box)[3] for box in _text_boxes(doc.pages[0]._page_box)) <= 287 * MM
