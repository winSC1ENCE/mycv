"""WCAG 2.1 contrast check for the text colours of the PDF palettes.

The relative luminance and the contrast ratio follow W3C WCAG 2.1. Normal text needs a
contrast ratio of at least 4.5 (level AA), large text at least 3.
"""

from __future__ import annotations

from dataclasses import dataclass

from apps.exports import cv_design

AA_NORMAL = 4.5  # [Dimensionless] minimum ratio for normal text
AA_LARGE = 3.0  # [Dimensionless] minimum ratio for large text

WHITE = "#ffffff"

# (foreground token, background token) pairs the PDF templates actually use for text.
# ``#ffffff`` stands for the literal white of the numbered badges and the centre column.
TEXT_PAIRS: tuple[tuple[str, str], ...] = (
    ("ink", "surface"),
    ("ink", "bg"),
    ("muted", "surface"),
    ("muted", "bg"),
    ("accent_deep", "surface"),
    ("accent_deep", "bg"),
    ("accent_deep", "accent_soft"),
    ("accent", "surface"),
    ("accent", "accent_soft"),
    (WHITE, "work"),
    (WHITE, "school"),
    ("accent_soft", "accent_deep"),
)


@dataclass(frozen=True)
class ContrastResult:
    """Contrast of one text colour on one background in one palette."""

    palette: str
    foreground: str
    background: str
    ratio: float  # [Dimensionless]

    @property
    def passes_aa(self) -> bool:
        """Whether the ratio reaches WCAG AA for normal text (4.5)."""
        return self.ratio >= AA_NORMAL


def relative_luminance(color: str) -> float:
    """Return the relative luminance of an sRGB colour.

    Args:
        color: Colour as ``#rrggbb``.

    Returns:
        Relative luminance [Dimensionless, 0 (black) to 1 (white)].

    References:
        W3C, Web Content Accessibility Guidelines (WCAG) 2.1, 2018, definition
        "relative luminance" (https://www.w3.org/TR/WCAG21/#dfn-relative-luminance).
    """
    linear: list[float] = []
    for i in (1, 3, 5):
        c = int(color[i : i + 2], 16) / 255
        linear.append(c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4)
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]


def contrast_ratio(foreground: str, background: str) -> float:
    """Return the WCAG contrast ratio of two colours.

    Args:
        foreground: Text colour as ``#rrggbb``.
        background: Background colour as ``#rrggbb``.

    Returns:
        Contrast ratio [Dimensionless, 1 to 21], symmetric in the two colours.

    References:
        W3C, Web Content Accessibility Guidelines (WCAG) 2.1, 2018, Success Criterion
        1.4.3 Contrast (Minimum), definition "contrast ratio"
        (https://www.w3.org/TR/WCAG21/#dfn-contrast-ratio).
    """
    lighter, darker = sorted(
        (relative_luminance(foreground), relative_luminance(background)), reverse=True
    )
    return (lighter + 0.05) / (darker + 0.05)


def check_palettes() -> list[ContrastResult]:
    """Return the contrast of every text pair in :data:`TEXT_PAIRS` for every palette."""
    results: list[ContrastResult] = []
    for name, palette in cv_design.palettes().items():
        t = cv_design.tokens(palette)
        for fg, bg in TEXT_PAIRS:
            ratio = contrast_ratio(t.get(fg, fg), t[bg])
            results.append(ContrastResult(name, fg, bg, ratio))
    return results
