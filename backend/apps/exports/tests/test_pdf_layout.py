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
    EducationFactory,
    ExperienceFactory,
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


def _render(design: str, lang: str) -> Any:
    person = PersonFactory()
    cat = SkillCategoryFactory(slug="backend", name="Backend")
    for level in (1, 3, 5):
        SkillFactory(category=cat, level=level)
    for _ in range(3):
        ExperienceFactory(person=person)
    EducationFactory(person=person)
    colors = cv_design.tokens(cv_design.palettes()[cv_design.DEFAULT_PALETTE])
    today = date(2026, 12, 4)
    data = cv_design.build(
        person,
        lang,
        colors=colors,
        public_url="https://cv.example.test/",
        photo_path=None,
        today=today,
    )
    html = cv_design.render_html(design, data, colors, today=today, variant="onepager")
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
