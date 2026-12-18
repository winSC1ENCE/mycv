"""Design layer of the one-page CV PDF: palettes, SVG parts and the data adapter.

Two designs share one data object: ``a`` (radio display, also the full multi-page
version) and ``b`` (template, three columns, one-pager only). The adapter turns the
ORM into plain frozen dataclasses, the SVG helpers draw signal bars and the timeline.
"""

from __future__ import annotations

import html as html_lib
import itertools
import math
import re
import tomllib
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from datetime import date
from functools import lru_cache
from pathlib import Path
from typing import Any

from django.conf import settings
from django.template.loader import render_to_string
from django.utils.html import escape, format_html, strip_tags
from django.utils.safestring import SafeString, mark_safe

from apps.cv import models

DESIGNS = ("a", "b")
VARIANTS = ("onepager", "full")
DEFAULT_VARIANT = "onepager"
DEFAULT_DESIGN = "a"
DEFAULT_PALETTE = "Aqua Rosa"
MAX_POINTS = 2
# Fitting steps (bullet lines per job, compact entries) tried in this order. Design b has narrow
# columns where the compact entry (organisation on the title line) does not fit, so it only
# lowers the number of bullet lines.
ONEPAGER_STEPS: dict[str, tuple[tuple[int, bool], ...]] = {
    "a": ((2, False), (1, False), (2, True), (1, True), (0, False), (0, True)),
    "b": ((2, False), (1, False), (0, False)),
}
MIN_JOB_GAP_MM = 1.0  # entries closer than this look cramped
TITLE_MM_PER_CHAR = 1.75  # bold 8.8 pt Inter, average
ORG_MM_PER_CHAR = 1.32  # 7.2 pt Inter, average
INLINE_MM = 70.0  # room left for title and organisation beside badge and period
BOTTOM_MM = 287.0  # the columns end here; text below it overflowed
MAX_POINT_CHARS = 110
MAX_SUMMARY_CHARS = 230
CORE_KINDS = (models.Chapter.Kind.WORK, models.Chapter.Kind.EDUCATION)
_HERE = Path(__file__).parent

LABELS: dict[str, dict[str, str]] = {
    "de": {
        "contact": "Kontakt",
        "experience": "Berufserfahrung",
        "education": "Ausbildung",
        "skills": "Fähigkeiten",
        "projects": "Projekte",
        "languages": "Sprachen",
        "interests": "Interessen",
        "certificate": "Zertifikat",
        "present": "heute",
        "legend": "1 wenig Theorie bis 5 Experte",
    },
    "en": {
        "contact": "Contact",
        "experience": "Experience",
        "education": "Education",
        "skills": "Skills",
        "projects": "Projects",
        "languages": "Languages",
        "interests": "Interests",
        "certificate": "Certificate",
        "present": "present",
        "legend": "1 theory only to 5 expert",
    },
}


@lru_cache(maxsize=1)
def palettes() -> dict[str, dict[str, str]]:
    """Return all palettes from ``palettes.toml``, name to role-to-colour map."""
    with (_HERE / "palettes.toml").open("rb") as fh:
        data = tomllib.load(fh)
    palettes_: dict[str, dict[str, str]] = data["palettes"]
    return palettes_


@lru_cache(maxsize=1)
def extras() -> dict[str, Any]:
    """Return the public extra texts (claims, hashtags, interests) from ``cv_extras.toml``."""
    with (_HERE / "cv_extras.toml").open("rb") as fh:
        data: dict[str, Any] = tomllib.load(fh)
    return data


def pdf_palette_name(person: models.Person) -> str:
    """Name of the PDF palette stored for a person.

    Args:
        person: The CV owner.

    Returns:
        ``pdf_palette``; if empty, the ``radio_palette`` ("same as radio"); an unknown
        name falls back to :data:`DEFAULT_PALETTE`.
    """
    name = person.pdf_palette or person.radio_palette
    return name if name in palettes() else DEFAULT_PALETTE


def check_choice(design: str, variant: str, palette: str) -> dict[str, str]:
    """Check one PDF choice (design, variant, palette) and return the errors by field.

    Args:
        design: Design name, one of :data:`DESIGNS`.
        variant: Variant name, one of :data:`VARIANTS`.
        palette: Palette name from ``palettes.toml``; empty means the default palette.

    Returns:
        Mapping of the field name (``design``, ``variant``, ``palette``) to a message;
        empty when the choice is valid. The full variant only exists as design ``a``.
    """
    errors: dict[str, str] = {}
    if design not in DESIGNS:
        errors["design"] = f"Must be one of {list(DESIGNS)}."
    if variant not in VARIANTS:
        errors["variant"] = f"Must be one of {list(VARIANTS)}."
    elif variant == "full" and design != DEFAULT_DESIGN:
        errors["design"] = "The full variant only exists as design a."
    if palette and palette not in palettes():
        errors["palette"] = f"Must be one of {sorted(palettes())}."
    return errors


def mix(a: str, b: str, share: float) -> str:
    """Mix hex colour ``a`` with ``b``.

    Args:
        a: First colour as ``#rrggbb``.
        b: Second colour as ``#rrggbb``.
        share: Share of ``a`` in the result [Dimensionless, 0 to 1].

    Returns:
        The mixed colour as ``#rrggbb``.
    """
    ca = [int(a[i : i + 2], 16) for i in (1, 3, 5)]
    cb = [int(b[i : i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(
        f"{round(p * share + q * (1 - share)):02x}" for p, q in zip(ca, cb, strict=True)
    )


def tokens(palette: dict[str, str]) -> dict[str, str]:
    """Derive the soft and line colours of a palette (no ``color-mix``, WeasyPrint-safe)."""
    t = dict(palette)
    t["accent_soft"] = mix(palette["accent"], palette["surface"], 0.16)
    t["accent_deep"] = mix(palette["accent"], palette["ink"], 0.55)
    t["line"] = mix(palette["ink"], palette["surface"], 0.12)
    for role in ("work", "school", "life"):
        t[f"{role}_soft"] = mix(palette[role], palette["surface"], 0.16)
    return t


def css_vars(t: dict[str, str]) -> str:
    """Return the tokens as a CSS ``:root`` rule."""
    return ":root{" + "".join(f"--{k.replace('_', '-')}:{v};" for k, v in t.items()) + "}"


def signal(level: int, color: str, off: str) -> SafeString:
    """Draw five signal bars like the reception meter of the radio pilot.

    Args:
        level: Rating [Dimensionless, 1 to 5].
        color: Colour of the active bars.
        off: Colour of the inactive bars.
    """
    heights = [4, 7, 10, 13, 16]
    bars = "".join(
        f'<rect x="{i * 5}" y="{16 - h}" width="3.4" height="{h}" rx="1" '
        f'fill="{color if i < level else off}"/>'
        for i, h in enumerate(heights)
    )
    return mark_safe(  # nosec B308 B703 # noqa: S308
        f'<svg class="sig" width="24" height="16" viewBox="0 0 24 16">{bars}</svg>'
    )


@dataclass(frozen=True)
class Station:
    """One entry of the timeline: a job or an education with its span in years."""

    tag: str
    label: str
    start: float
    end: float


def _tracks(items: list[Station]) -> list[int]:
    """Give overlapping stations separate tracks (greedy by start)."""
    ends: list[float] = []
    placed: list[tuple[int, int]] = []
    for n in sorted(range(len(items)), key=lambda k: items[k].start):
        for k, e in enumerate(ends):
            if items[n].start >= e + 0.05:
                ends[k] = items[n].end
                placed.append((n, k))
                break
        else:
            ends.append(items[n].end)
            placed.append((n, len(ends) - 1))
    return [k for _, k in sorted(placed)]


TAG_FONT_SIZE = 2.9  # [mm] digit or letter in a station disc
TAG_FONT_SIZE_WIDE = 2.3  # [mm] two-digit numbers, so "10" stays inside the disc


# Horizontal correction [em] for glyphs whose side bearings are uneven (measured, Inter Bold).
_TAG_DX = {"1": -0.023, "7": 0.015, "9": 0.015, "a": 0.025, "b": -0.021, "c": 0.017}
_TAG_DX |= {"d": 0.025, "f": -0.016, "g": 0.029, "10": -0.024}


def _tag_shift(tag: str) -> float:
    """Vertical shift [em] that puts the ink of a tag on its disc's centre line.

    Digits are centred on their cap height (0.36 em above the baseline). Lower-case letters sit
    on the x-height centre, letters with ascenders or descenders on the centre of their own ink.
    Values were measured from the rendered glyphs (Inter Bold) against the disc centres.
    """
    if not tag.isalpha():
        return -0.01
    if tag in "bdfhik":
        return -0.018
    if tag == "g":
        return 0.192
    if tag == "j":
        return 0.09
    return 0.085


def metro(
    work: list[Station],
    edu: list[Station],
    t: dict[str, str],
    width: float,
    today: float,
) -> SafeString:
    """Draw the time scale as fine lines with numbered (work) and lettered (education) stations.

    Work sits above the axis, education below. Overlapping stations get their own track.

    Args:
        work: Work stations (numbered, 1 is the newest).
        edu: Education stations (lettered).
        t: Colour tokens.
        width: Drawing width [mm].
        today: Today as fractional year [years]; the scale ends one year later.
    """
    if not work and not edu:
        return mark_safe("")  # nosec B308 B703
    y0 = float(math.floor(min(s.start for s in work + edu)))
    y1 = float(math.floor(today)) + 1.0
    span = y1 - y0
    pitch, fs, radius = 4.8, 2.5, 2.1
    tw, te = _tracks(work), _tracks(edu)
    ya = (max(tw) + 1) * pitch + 1.0
    ring_c, lw, ls, mut = t["surface"], t["work"], t["school"], t["muted"]

    def x(v: float) -> float:
        return (v - y0) / span * width

    parts = [
        f'<rect x="{x(today):.2f}" y="0" width=".45" height="{ya + 11.6:.2f}" '
        f'fill="{t["accent"]}"/>',
        f'<rect x="0" y="{ya - 0.12:.2f}" width="{width}" height=".25" fill="{mut}"/>',
    ]
    for yy in range(int(y0), int(y1)):
        tall = yy % 5 == 0
        parts.append(
            f'<rect x="{x(yy):.2f}" y="{ya - (1.4 if tall else 0.7):.2f}" width=".2" '
            f'height="{2.8 if tall else 1.4}" fill="{mut}"/>'
        )
        if tall:
            parts.append(
                f'<text x="{x(yy):.2f}" y="{ya + 4.6:.2f}" font-size="{fs}" font-weight="700" '
                f'fill="{mut}" text-anchor="middle">{yy}</text>'
            )

    def draw(s: Station, y: float, col: str) -> None:
        xa, xb = x(s.start), x(s.end)
        parts.append(
            f'<line x1="{xa:.2f}" y1="{y:.2f}" x2="{xb:.2f}" y2="{y:.2f}" stroke="{col}" '
            f'stroke-width=".55" stroke-linecap="round"/>'
        )
        for cx_end in (xa, xb) if xb - xa > 1.2 else (xa,):
            parts.append(
                f'<circle cx="{cx_end:.2f}" cy="{y:.2f}" r=".8" fill="{ring_c}" '
                f'stroke="{col}" stroke-width=".35"/>'
            )
        cx = (xa + xb) / 2
        tag_fs = TAG_FONT_SIZE if len(s.tag) == 1 else TAG_FONT_SIZE_WIDE
        parts.append(
            f'<circle cx="{cx:.2f}" cy="{y:.2f}" r="{radius}" fill="{col}" '
            f'stroke="{ring_c}" stroke-width=".5"/>'
        )
        parts.append(
            f'<text x="{cx + tag_fs * _TAG_DX.get(s.tag, 0.0):.2f}" '
            f'y="{y + tag_fs * (0.36 - _tag_shift(s.tag)):.2f}" '
            f'font-size="{tag_fs}" font-weight="700" fill="#ffffff" text-anchor="middle">'
            f"{s.tag}</text>"
        )

    for s, k in zip(work, tw, strict=True):
        draw(s, ya - 2.2 - k * pitch, lw)
    for s, k in zip(edu, te, strict=True):
        draw(s, ya + 7.6 + k * pitch, ls)
    height = ya + 7.6 + 4.4
    return mark_safe(  # nosec B308 B703 # noqa: S308
        f'<svg class="dial" width="{width}mm" height="{height:.1f}mm" '
        f'viewBox="0 0 {width} {height:.1f}">{"".join(parts)}</svg>'
    )


@dataclass(frozen=True)
class Job:
    """A work or education entry as shown on the page."""

    tag: str
    title: str
    org: str
    period: str
    points: tuple[str, ...]
    note: str
    techs: tuple[str, ...] = ()

    @property
    def inline_org(self) -> bool:
        """True if title and organisation fit on one line of the compact entry (about 70 mm)."""
        return TITLE_MM_PER_CHAR * len(self.title) + ORG_MM_PER_CHAR * len(self.org) <= INLINE_MM


@dataclass(frozen=True)
class ProjectEntry:
    """A project selected for the full CV (usually a GitHub repository)."""

    name: str
    summary: str
    points: tuple[str, ...]
    techs: tuple[str, ...]
    repo: str
    host: str


@dataclass(frozen=True)
class SkillRow:
    """A skill name with its rendered signal bars."""

    name: str
    signal: SafeString
    signal_light: SafeString


@dataclass(frozen=True)
class SkillGroup:
    """A named group of skills."""

    name: str
    rows: tuple[SkillRow, ...]


@dataclass(frozen=True)
class CvDesign:
    """Everything the three one-page templates need."""

    lang: str
    labels: dict[str, str]
    name: str
    title: str
    summary: str
    web: str
    email: str
    github: str
    location: str
    photo: str | None
    claims: tuple[str, ...]
    hashtags: tuple[str, ...]
    interests: tuple[str, ...]
    experience: tuple[Job, ...]
    education: tuple[Job, ...]
    skills: tuple[SkillGroup, ...]
    languages: tuple[SkillRow, ...]
    certificate: str
    work: tuple[Station, ...]
    edu: tuple[Station, ...]
    projects: tuple[ProjectEntry, ...] = ()


def _text(obj: object, field: str, lang: str) -> str:
    base: str = getattr(obj, field, "")
    if lang != "de":
        return base
    de: str = getattr(obj, f"{field}_de", "")
    return de or base


def _claims(person: models.Person, lang: str, extras: dict[str, Any]) -> tuple[str, ...]:
    """Header line parts: the person's tagline (split at ``·``) or the default claims."""
    tagline = _text(person, "tagline", lang)
    parts = tuple(p.strip() for p in tagline.split("·") if p.strip())
    return parts or tuple(extras["claims"])


_LINK = re.compile(r"\[([^\]]+)\]\(([^\s()]*(?:\([^\s()]*\)[^\s()]*)*)\)")
_SAFE_LINKS = ("http://", "https://", "mailto:")
_ITEM = re.compile(r"^(\s*)(?:[-*+]|\d+\.)\s+")
Segment = tuple[str, str | None]  # (text, url or None)


def _marks(text: str) -> str:
    """Drop markdown emphasis markers so a clipped text never starts or ends with ``_``."""
    return re.sub(r"[*_`]", "", text)


def _segments(text: str) -> list[Segment]:
    """Split markdown into text and link parts; only http(s) and mailto links keep their URL.

    A link with another scheme (``javascript:``, relative paths) is reduced to its text. Emphasis
    markers are removed from the text but never from a URL.
    """
    segs: list[Segment] = []
    pos = 0
    for m in _LINK.finditer(text):
        segs.append((_marks(text[pos : m.start()]), None))
        label, url = m.groups()
        segs.append((_marks(label), url if url.lower().startswith(_SAFE_LINKS) else None))
        pos = m.end()
    segs.append((_marks(text[pos:]), None))
    return [seg for seg in segs if seg[0]]


def _plain(text: str) -> str:
    """Markdown to plain text: emphasis markers dropped, ``[text](url)`` reduced to ``text``."""
    return "".join(label for label, _ in _segments(text))


def _rich(segs: list[Segment]) -> SafeString:
    """Escape the segments and wrap linked ones in ``<a href>`` (clickable in the PDF)."""
    out = "".join(
        format_html('<a href="{}">{}</a>', url, label) if url else escape(label)
        for label, url in segs
    )
    return mark_safe(out)  # nosec B308 B703 # noqa: S308  (every part is escaped)


def text_of(markup: str) -> str:
    """Return the visible text of a point (its ``<a>`` tags removed, entities decoded)."""
    return html_lib.unescape(strip_tags(markup))


def _clip(text: str, limit: int) -> str:
    """Shorten ``text`` to ``limit`` characters: at a sentence end, else at a word plus ellipsis."""
    if len(text) <= limit:
        return text
    cut = text[:limit]
    ends = [m.end() for m in re.finditer(r"[.!?](?=\s)", cut)]
    if ends and ends[-1] > limit // 2:
        return cut[: ends[-1]].strip()
    return cut.rsplit(" ", 1)[0].rstrip(",;:") + "…"


def _clip_segments(segs: list[Segment], limit: int) -> list[Segment]:
    """Clip the visible text like :func:`_clip`; links inside the kept part stay links."""
    plain = "".join(label for label, _ in segs)
    clipped = _clip(plain, limit)
    if clipped == plain:
        return segs
    ellipsis = not plain.startswith(clipped)
    keep = len(clipped) - (1 if ellipsis else 0)
    out: list[Segment] = []
    for label, url in segs:
        if keep <= 0:
            break
        out.append((label[:keep], url))
        keep -= len(label)
    return out + [("…", None)] * ellipsis


def _group_nested(lines: list[str]) -> list[str]:
    """Fold a line ending in ``:`` and its sub list into one line ``Heading: a; b; c``.

    The sub items are the lines indented deeper than the heading or, for a heading that is not
    itself a list item (``Modules:`` above ``- a``), the list items that follow it. A heading
    without items stays as it is.
    """
    out: list[str] = []
    i = 0
    while i < len(lines):
        line = lines[i]
        i += 1
        indent = len(line) - len(line.lstrip())
        is_item = bool(_ITEM.match(line))
        if line.rstrip().endswith(":"):
            subs: list[str] = []
            while i < len(lines):
                nxt = lines[i]
                deeper = len(nxt) - len(nxt.lstrip()) > indent
                if not (deeper or (not is_item and _ITEM.match(nxt))):
                    break
                subs.append(_ITEM.sub("", nxt).strip().rstrip(";"))
                i += 1
            if subs:
                line = f"{_ITEM.sub('', line).strip()} " + "; ".join(subs)
        out.append(_ITEM.sub("", line).strip())
    return [ln for ln in out if ln]


def _points(text: str, *, full: bool = False, limit: int = MAX_POINTS) -> tuple[str, ...]:
    """Turn a markdown description into bullet lines (HTML-safe, links as ``<a>``).

    A single paragraph is split into sentences, so a long description still yields bullets. A
    line ending in ``:`` with a sub list becomes one line ``Heading: a; b; c``. The one-pager
    keeps at most ``limit`` short lines, the full version keeps everything.
    """
    lines = _group_nested([ln for ln in text.splitlines() if ln.strip()])
    if len(lines) == 1:
        lines = re.split(r"(?<=[.!?])\s+", lines[0])
    if full:
        return tuple(_rich(_segments(ln)) for ln in lines)
    return tuple(_rich(_clip_segments(_segments(ln), MAX_POINT_CHARS)) for ln in lines[:limit])


def _frac(d: date, end: bool) -> float:
    return d.year + (d.month - 1) / 12 + (1 / 12 if end else 0)


YEAR_END_SHARE = 0.95  # a year-precise end is drawn at 95 % of that year (station stays inside it)


@dataclass(frozen=True)
class Entry:
    """A work or education entry taken from a chapter.

    ``end`` is the last day of the period named by ``end_precision`` (as chapters store it);
    ``None`` means ongoing.
    """

    title: str
    org: str
    start: date
    start_precision: str
    end: date | None
    end_precision: str
    description: str
    techs: tuple[str, ...]
    short_title: str


@dataclass(frozen=True)
class Source:
    """The CV rows the PDF reads: work and education as plain entries, all exported chapters."""

    work: tuple[Entry, ...]
    education: tuple[Entry, ...]
    chapters: tuple[models.Chapter, ...] = ()


def exported_chapters(person: models.Person) -> list[models.Chapter]:
    """Return the chapters the PDF may show.

    The export is staff-only, so visibility ``key`` is allowed (the staff user holds every
    key); unpublished and ``private`` chapters are never exported. Milestones are not part of
    the PDF (the timeline of the CV shows work and education only) and are skipped by the
    callers.

    Args:
        person: Owner of the chapters.

    Returns:
        The exported chapters: work and education newest first (ties by admin order), all other
        kinds in admin order.
    """
    chapters = list(
        person.chapters.exclude(visibility=models.Chapter.Visibility.PRIVATE)
        .order_by("order", "id")
        .prefetch_related("technologies", "chapter_media__media")
    )
    # Work and education run newest first (the CV numbers them that way), ties by admin
    # order; the stable sort keeps the admin order for all other kinds.
    chapters.sort(key=lambda c: -c.start.toordinal() if c.kind in CORE_KINDS and c.start else 0)
    return chapters


def _fmt_date(d: date, precision: str) -> str:
    """Format a date for the period line: year ``2019``, otherwise month ``03/2019``."""
    return f"{d:%Y}" if precision == models.Chapter.Precision.YEAR else f"{d:%m/%Y}"


def _start_pos(e: Entry) -> float:
    """Timeline position of the period start [years]; a year-precise start is 1 January."""
    if e.start_precision == models.Chapter.Precision.YEAR:
        return float(e.start.year)
    return _frac(e.start, False)


def _end_pos(e: Entry, now: float) -> float:
    """Timeline position of the period end [years]; ongoing ends at ``now``."""
    if e.end is None:
        return now
    if e.end_precision == models.Chapter.Precision.YEAR:
        return e.end.year + YEAR_END_SHARE
    return _frac(e.end, True)


def _chapter_entry(ch: models.Chapter, lang: str, shorts: dict[str, str]) -> Entry:
    assert ch.start is not None  # only hobbies may lack a start (database constraint)
    return Entry(
        title=_text(ch, "title", lang),
        org=ch.organisation,
        start=ch.start,
        start_precision=ch.start_precision,
        end=ch.end,
        end_precision=ch.end_precision,
        description=_text(ch, "details", lang) or _text(ch, "summary", lang),
        techs=tuple(t.name for t in ch.technologies.all()),
        short_title=_text(ch, "short_title", lang) or shorts.get(ch.organisation, ""),
    )


def load_source(person: models.Person, lang: str, shorts: dict[str, str]) -> Source:
    """Collect the work and education entries from the exported chapters.

    Args:
        person: Owner of the entries.
        lang: ``de`` or ``en``.
        shorts: Short labels by organisation (``cv_extras.toml``), the fallback of ``short_title``.

    Returns:
        The entries (work and education newest first) and all exported chapters.
    """
    shown = exported_chapters(person)
    return Source(
        tuple(_chapter_entry(c, lang, shorts) for c in shown if c.kind == models.Chapter.Kind.WORK),
        tuple(
            _chapter_entry(c, lang, shorts)
            for c in shown
            if c.kind == models.Chapter.Kind.EDUCATION
        ),
        tuple(shown),
    )


def _project_entry(
    name: str, summary: str, description: str, techs: tuple[str, ...], repo_url: str, url: str
) -> ProjectEntry:
    link = repo_url or url
    host = "GitHub" if "github.com" in repo_url else ("Web" if link else "")
    return ProjectEntry(
        name=name,
        summary=summary,
        points=_points(description, full=True),
        techs=techs,
        repo=link.split("//", 1)[-1].rstrip("/"),
        host=host,
    )


def _projects(
    lang: str,
    source: Source,
    slugs: tuple[str, ...] | None = None,
) -> tuple[ProjectEntry, ...]:
    """Projects for the full CV, with the repository shown as a path.

    Args:
        lang: ``de`` or ``en``.
        source: Entries of :func:`load_source`; its project chapters are used.
        slugs: Explicit selection (exported projects, in the given order). ``None`` uses the
            projects flagged ``show_in_pdf`` in admin order. Chapters are matched by their own
            ``Chapter.slug``.
    """
    found = [c for c in source.chapters if c.kind == models.Chapter.Kind.PROJECT]
    if slugs is None:
        chosen = [c for c in found if c.show_in_pdf]
    else:
        chapter_by_slug = {c.slug: c for c in found if c.slug}
        chosen = [chapter_by_slug[s] for s in slugs if s in chapter_by_slug]
    return tuple(
        _project_entry(
            _text(c, "title", lang),
            _plain(_text(c, "summary", lang)),
            _text(c, "details", lang),
            tuple(t.name for t in c.technologies.all()),
            c.repo_url,
            c.url,
        )
        for c in chosen
    )


def project_choices(person: models.Person) -> list[tuple[str, str, bool]]:
    """Projects the PDF can select by slug: ``(slug, name, show_in_pdf)`` in admin order.

    Exported project chapters with a slug.
    """
    return [
        (c.slug, c.title, c.show_in_pdf)
        for c in exported_chapters(person)
        if c.kind == models.Chapter.Kind.PROJECT and c.slug
    ]


# Group name of technologies without a category, per language.
OTHER_GROUP = {"de": "Weitere", "en": "Other"}
# Signal bars (1 to 5) per CEFR level; C1 and C2 both fill all five bars.
CEFR_BARS = {"A1": 1, "A2": 2, "B1": 3, "B2": 4, "C1": 5, "C2": 5}


def _skill_groups(lang: str, colors: dict[str, str]) -> tuple[list[SkillGroup], list[SkillRow]]:
    """Skill groups from the Technology table and language rows from Language.

    Technologies flagged ``show_in_radio`` (the Stack of the admin) and published make the skill
    list. The group is ``Technology.category`` (empty: "Weitere" / "Other", listed last), the
    groups appear in the order of their first technology, the rows keep the admin order
    (``order``, ``id``) and the bars show ``Technology.level``. Languages come from ``Language``
    in admin order; the bars follow the CEFR level (``CEFR_BARS``).

    Args:
        lang: ``de`` or ``en``.
        colors: Colour tokens (see :func:`tokens`).

    Returns:
        The skill groups and the language rows.
    """
    by_category: dict[str, list[SkillRow]] = {}
    for tech in models.Technology.objects.filter(show_in_radio=True, is_published=True).order_by(
        "order", "id"
    ):
        by_category.setdefault(tech.category.strip(), []).append(
            SkillRow(
                tech.name,
                signal(tech.level, colors["accent"], colors["line"]),
                signal(tech.level, "#ffffff", colors["accent_deep"]),
            )
        )
    other = by_category.pop("", None)
    groups = [SkillGroup(name, tuple(rows)) for name, rows in by_category.items()]
    if other:
        groups.append(SkillGroup(OTHER_GROUP[lang], tuple(other)))
    langs = [
        SkillRow(
            _text(language, "name", lang),
            signal(CEFR_BARS[language.cefr], colors["accent"], colors["line"]),
            signal(CEFR_BARS[language.cefr], "#ffffff", colors["accent_deep"]),
        )
        for language in models.Language.objects.all()
    ]
    return groups, langs


def _short(name: str, shorts: dict[str, str]) -> str:
    return shorts.get(name) or name.split(",")[0][:12]


def build(
    person: models.Person,
    lang: str,
    *,
    colors: dict[str, str],
    public_url: str,
    photo_path: str | None,
    today: date,
    full: bool = False,
    project_slugs: tuple[str, ...] | None = None,
    max_points: int = MAX_POINTS,
) -> CvDesign:
    """Assemble the design data from the chapters, skills and person.

    Args:
        person: The published person with prefetched relations.
        lang: ``de`` or ``en``.
        colors: Colour tokens (see :func:`tokens`).
        public_url: Visitor-facing origin shown as web address.
        photo_path: Absolute path of the photo file, or ``None``.
        today: Reference date for ongoing stations.
        full: True keeps complete descriptions and technologies (multi-page version).
        project_slugs: Explicit project selection for the full version (see ``_projects``).
        max_points: Bullet lines per job on the one-pager; ``fit_onepager`` lowers it for long CVs.
    """
    ex = extras()[lang]
    labels = LABELS[lang]
    shorts: dict[str, str] = extras().get("short", {})
    now = today.year + (today.month - 1) / 12 + 1 / 12

    source = load_source(person, lang, shorts)
    jobs, work = [], []
    for n, e in enumerate(source.work, 1):
        period = f"{_fmt_date(e.start, e.start_precision)} - " + (
            _fmt_date(e.end, e.end_precision) if e.end else labels["present"]
        )
        jobs.append(
            Job(
                str(n),
                e.title,
                e.org,
                period,
                _points(e.description, full=full, limit=max_points),
                "",
                e.techs if full else (),
            )
        )
        work.append(
            Station(str(n), e.short_title or _short(e.org, shorts), _start_pos(e), _end_pos(e, now))
        )

    edus, edu = [], []
    for n, ed in enumerate(source.education):
        period = f"{_fmt_date(ed.start, ed.start_precision)} - " + (
            _fmt_date(ed.end, ed.end_precision) if ed.end else labels["present"]
        )
        note = next(iter(_points(ed.description, limit=max_points)), "")
        points = _points(ed.description, full=True) if full else ()
        tag = "abcdefghij"[n]
        edus.append(Job(tag, ed.title, ed.org, period, points, "" if full else note))
        edu.append(
            Station(
                tag, ed.short_title or _short(ed.org, shorts), _start_pos(ed), _end_pos(ed, now)
            )
        )

    groups, langs = _skill_groups(lang, colors)

    github = next(
        (ln.url.split("//", 1)[-1] for ln in person.social_links.all() if ln.platform == "github"),
        "",
    )
    projects = _projects(lang, source, project_slugs) if full else ()
    certs = [c for c in person.certificates.all() if c.is_published]
    certificate = (
        f"{_text(certs[0], 'name', lang)}, {certs[0].issuer} ({certs[0].issue_date:%Y})"
        if certs
        else ""
    )
    hobbies = [
        _text(c, "title", lang) for c in source.chapters if c.kind == models.Chapter.Kind.HOBBY
    ]
    interests = tuple(hobbies) if hobbies else tuple(ex["interests"])
    return CvDesign(
        lang=lang,
        labels=labels,
        name=person.full_name,
        title=_text(person, "title", lang),
        summary=(
            _plain(_text(person, "summary", lang))
            if full
            else _clip(_plain(_text(person, "summary", lang)), MAX_SUMMARY_CHARS)
        ),
        web=public_url.split("//", 1)[-1].rstrip("/"),
        email=person.email,
        github=github,
        location=person.location,
        photo=photo_path,
        claims=_claims(person, lang, ex),
        hashtags=tuple(ex["hashtags"]),
        interests=interests,
        experience=tuple(jobs),
        education=tuple(edus),
        skills=tuple(groups),
        languages=tuple(langs),
        certificate=certificate,
        work=tuple(work),
        edu=tuple(edu),
        projects=projects,
    )


def _css(design: str, colors: dict[str, str], *, full: bool) -> str:
    """Return the token rule, base and design stylesheet with the font directory filled in."""
    root = Path(settings.BASE_DIR)
    fonts = (root / "static" / "fonts").resolve()
    sheets = [
        (root / "templates" / "exports" / "cv_design" / f"{name}.css").read_text(encoding="utf-8")
        for name in (("full",) if full else ("base", design))
    ]
    css = "".join(sheets).replace("__FONTS__", str(fonts)).replace("__PAPER__", colors["surface"])
    return css_vars(colors) + css


def render_html(
    design: str,
    data: CvDesign,
    colors: dict[str, str],
    *,
    today: date,
    variant: str = DEFAULT_VARIANT,
    tight: bool = False,
) -> str:
    """Render one design to HTML.

    Args:
        design: One of :data:`DESIGNS`; the full variant is always design ``a``.
        data: Output of :func:`build`.
        colors: Colour tokens (see :func:`tokens`).
        today: Reference date for the timeline marker.
        variant: ``onepager`` or ``full`` (multi-page, no one-pager page).
        tight: Compact entries (organisation on the title line) for very long CVs; design a only.
    """
    now = today.year + (today.month - 1) / 12 + 1 / 12
    full = variant == "full"
    return render_to_string(
        "exports/cv_design/full.html" if full else f"exports/cv_design/{design}.html",
        {
            "d": data,
            "tight": tight,
            "css": _css(design, colors, full=full),
            "life_soft": colors["life_soft"],
            "dial": metro(list(data.work), list(data.edu), colors, 160 if full else 176, now),
        },
    )


def _text_boxes(box: Any) -> Iterator[Any]:
    from weasyprint.formatting_structure import boxes

    if isinstance(box, boxes.TextBox) and box.text.strip():
        yield box
    for child in getattr(box, "children", []):
        yield from _text_boxes(child)


def _jobs(box: Any) -> Iterator[Any]:
    from weasyprint.formatting_structure import boxes

    element = getattr(box, "element", None)
    classes = (element.get("class") or "").split() if element is not None else []
    if "job" in classes and not isinstance(box, boxes.TextBox):
        yield box
    for child in getattr(box, "children", []):
        yield from _jobs(child)


def _asides(box: Any) -> Iterator[Any]:
    element = getattr(box, "element", None)
    if element is not None and element.tag == "aside":
        yield box
    for child in getattr(box, "children", []):
        yield from _asides(child)


def expected_texts(data: CvDesign) -> tuple[str, ...]:
    """Texts of the one-pager that must appear on the page: entries, skills and certificate."""
    texts: list[str] = []
    for job in (*data.experience, *data.education):
        texts += [job.title, job.org, *(text_of(p) for p in job.points), text_of(job.note)]
    texts += [row.name for group in data.skills for row in group.rows]
    texts.append(data.certificate)
    return tuple(t for t in texts if t)


def layout_ok(
    html: str,
    base_url: str,
    font_config: Any | None = None,
    expected: tuple[str, ...] = (),
) -> bool:
    """True if the one-pager renders on one page with its text inside the sheet and not overlapping.

    Measures WeasyPrint's boxes (px, 96 dpi): the fixed-height columns overflow into each other
    when a CV has many entries, and entries must keep a minimum gap.

    Args:
        html: Rendered one-pager HTML.
        base_url: Base for relative URLs (fonts, photo).
        font_config: Shared WeasyPrint ``FontConfiguration``, so the fonts are decompressed once.
        expected: Texts that must all be laid out on the page. WeasyPrint silently drops what
            does not fit into an absolutely positioned column, so a missing text means a cut.
    """
    from weasyprint import HTML

    doc = HTML(string=html, base_url=base_url).render(font_config=font_config)
    if len(doc.pages) != 1:
        return False
    px_per_mm = 96 / 25.4
    limit = BOTTOM_MM * px_per_mm
    rects = [
        (b.position_x, b.position_y, b.position_x + b.width, b.position_y + b.height)
        for b in _text_boxes(doc.pages[0]._page_box)
    ]
    if any(y1 > limit for _, _, _, y1 in rects):
        return False
    shown = "".join("".join(b.text.split()) for b in _text_boxes(doc.pages[0]._page_box))
    if any("".join(text.split()) not in shown for text in expected):
        return False  # something was cut off the column
    for aside in list(_asides(doc.pages[0]._page_box))[:1]:
        edge = aside.border_box_x()
        for x0, y0, x1, _ in rects:
            if y0 >= aside.border_box_y() and x0 < edge - 1 and x1 > edge:
                return False  # a line of the main column runs under the side column
    unique = {id(b.element): b for b in _jobs(doc.pages[0]._page_box)}  # one box per entry
    columns: dict[int, list[Any]] = {}
    for job in unique.values():
        columns.setdefault(round(job.border_box_x()), []).append(job)
    for column in columns.values():
        column.sort(key=lambda b: b.border_box_y())
        for above, below in itertools.pairwise(column):
            gap = below.border_box_y() - (above.border_box_y() + above.border_height())
            if gap < MIN_JOB_GAP_MM * px_per_mm:
                return False  # entries touch: the column has no room left
    for i, (ax0, ay0, ax1, ay1) in enumerate(rects):
        for bx0, by0, bx1, by1 in rects[i + 1 :]:
            if min(ax1, bx1) - max(ax0, bx0) > 2.0 and min(ay1, by1) - max(ay0, by0) > 5.0:
                return False
    return True


def fit_onepager(
    make: Callable[[int], CvDesign],
    design: str,
    colors: dict[str, str],
    *,
    today: date,
    base_url: str,
    font_config: Any | None = None,
) -> str:
    """Render the one-pager with as many bullet lines per job as fit on the page.

    Tries two bullet lines per job, then one, then the same with compact entries (organisation on
    the title line), then none; a CV that still does not fit is returned at the smallest size.

    Args:
        make: Builds the design data for a given number of bullet lines per job.
        design: One of :data:`DESIGNS`.
        colors: Colour tokens (see :func:`tokens`).
        today: Reference date for the timeline marker.
        base_url: Base for relative URLs (fonts, photo).
        font_config: Shared WeasyPrint ``FontConfiguration`` (see :func:`layout_ok`).

    Returns:
        The rendered HTML.
    """
    html = ""
    steps = ONEPAGER_STEPS[design]
    for points, tight in steps:
        data = make(points)
        html = render_html(design, data, colors, today=today, variant="onepager", tight=tight)
        if layout_ok(html, base_url, font_config, expected_texts(data)):
            break
    return html
