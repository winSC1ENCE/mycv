"""Design layer of the one-page CV PDF: palettes, SVG parts and the data adapter.

Two designs share one data object: ``a`` (radio display, also the full multi-page
version) and ``b`` (template, three columns, one-pager only). The adapter turns the
ORM into plain frozen dataclasses, the SVG helpers draw signal bars and the timeline.
"""

from __future__ import annotations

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
from django.utils.safestring import SafeString, mark_safe

from apps.cv import models

DESIGNS = ("a", "b")
VARIANTS = ("onepager", "full")
DEFAULT_VARIANT = "onepager"
DEFAULT_DESIGN = "a"
DEFAULT_PALETTE = "Aqua Rosa"
MAX_POINTS = 2
MIN_JOB_GAP_MM = 1.0  # entries closer than this look cramped
TITLE_MM_PER_CHAR = 1.75  # bold 8.8 pt Inter, average
ORG_MM_PER_CHAR = 1.32  # 7.2 pt Inter, average
INLINE_MM = 70.0  # room left for title and organisation beside badge and period
BOTTOM_MM = 287.0  # the columns end here; text below it overflowed
MAX_POINT_CHARS = 110
MAX_SUMMARY_CHARS = 230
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
    other_education: str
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


def _plain(text: str) -> str:
    """Drop markdown emphasis markers so a clipped text never starts or ends with ``_``."""
    return re.sub(r"[*_`]", "", text)


def _clip(text: str, limit: int) -> str:
    """Shorten ``text`` to ``limit`` characters: at a sentence end, else at a word plus ellipsis."""
    if len(text) <= limit:
        return text
    cut = text[:limit]
    ends = [m.end() for m in re.finditer(r"[.!?](?=\s)", cut)]
    if ends and ends[-1] > limit // 2:
        return cut[: ends[-1]].strip()
    return cut.rsplit(" ", 1)[0].rstrip(",;:") + "…"


def _points(text: str, *, full: bool = False, limit: int = MAX_POINTS) -> tuple[str, ...]:
    """Turn a markdown description into plain bullet lines.

    A single paragraph is split into sentences, so a long description still yields bullets.
    The one-pager keeps at most ``limit`` short lines, the full version keeps everything.
    """
    lines = [re.sub(r"^\s*(?:[-*+]|\d+\.)\s+", "", ln).strip() for ln in text.splitlines()]
    lines = [re.sub(r"[*_`]", "", ln) for ln in lines if ln]
    if len(lines) == 1:
        lines = re.split(r"(?<=[.!?])\s+", lines[0])
    if full:
        return tuple(lines)
    return tuple(_clip(ln, MAX_POINT_CHARS) for ln in lines[:limit])


def _frac(d: date, end: bool) -> float:
    return d.year + (d.month - 1) / 12 + (1 / 12 if end else 0)


def _projects(
    person: models.Person, lang: str, slugs: tuple[str, ...] | None = None
) -> tuple[ProjectEntry, ...]:
    """Projects for the full CV, with the repository shown as a path.

    Args:
        person: Owner of the projects.
        lang: ``de`` or ``en``.
        slugs: Explicit selection (published projects, in the given order). ``None`` uses the
            projects flagged ``show_in_pdf`` in admin order.
    """
    published = person.projects.filter(is_published=True).prefetch_related("technologies")
    if slugs is None:
        ordered = list(published.filter(show_in_pdf=True).order_by("order", "id"))
    else:
        by_slug = {pr.slug: pr for pr in published.filter(slug__in=slugs)}
        ordered = [by_slug[slug] for slug in slugs if slug in by_slug]
    entries = []
    for pr in ordered:
        link = pr.repo_url or pr.url
        host = "GitHub" if "github.com" in pr.repo_url else ("Web" if link else "")
        entries.append(
            ProjectEntry(
                name=_text(pr, "name", lang),
                summary=_text(pr, "summary", lang),
                points=_points(_text(pr, "description", lang), full=True),
                techs=tuple(t.name for t in pr.technologies.all()),
                repo=link.split("//", 1)[-1].rstrip("/"),
                host=host,
            )
        )
    return tuple(entries)


def _skill_name(skill: models.Skill, lang: str) -> str:
    """Technologies of a tier skill on one row, else the skill's own (localised) name."""
    techs = [t.name for t in skill.technologies.all()]
    return ", ".join(techs) if techs else _text(skill, "name", lang).split(" — ")[0]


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
    """Assemble the design data from the ORM.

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

    jobs, work = [], []
    experiences = [e for e in person.experiences.all() if e.is_published]
    for n, e in enumerate(experiences, 1):
        a = e.start_date
        b = e.end_date
        period = f"{a:%m/%Y} - " + (f"{b:%m/%Y}" if b else labels["present"])
        jobs.append(
            Job(
                str(n),
                _text(e, "role", lang),
                e.company,
                period,
                _points(_text(e, "description", lang), full=full, limit=max_points),
                "",
                tuple(t.name for t in e.technologies.all()) if full else (),
            )
        )
        work.append(
            Station(
                str(n), _short(e.company, shorts), _frac(a, False), _frac(b, True) if b else now
            )
        )

    edus, edu = [], []
    educations = [e for e in person.educations.all() if e.is_published]
    for n, ed in enumerate(educations):
        a, b = ed.start_date, ed.end_date
        period = f"{a.year} - " + (str(b.year) if b else labels["present"])
        note = next(iter(_points(_text(ed, "description", lang), limit=max_points)), "")
        points = _points(_text(ed, "description", lang), full=True) if full else ()
        tag = "abcdefghij"[n]
        edus.append(
            Job(
                tag,
                _text(ed, "degree", lang),
                ed.institution,
                period,
                points,
                "" if full else note,
            )
        )
        edu.append(
            Station(tag, _short(ed.institution, shorts), float(a.year), b.year + 0.95 if b else now)
        )

    groups: list[SkillGroup] = []
    langs: list[SkillRow] = []
    categories = models.SkillCategory.objects.filter(is_published=True).prefetch_related(
        "skills__technologies"
    )
    for cat in categories.order_by("order", "id"):
        rows = tuple(
            SkillRow(
                _skill_name(s, lang),
                signal(s.level, colors["accent"], colors["line"]),
                signal(s.level, "#ffffff", colors["accent_deep"]),
            )
            for s in cat.skills.all()
            if s.show_in_pdf and s.is_published
        )
        if cat.slug == "languages":
            langs = list(rows)
        elif rows:
            groups.append(SkillGroup(_text(cat, "name", lang), rows))

    github = next(
        (ln.url.split("//", 1)[-1] for ln in person.social_links.all() if ln.platform == "github"),
        "",
    )
    projects = _projects(person, lang, project_slugs) if full else ()
    certs = [c for c in person.certificates.all() if c.is_published]
    certificate = (
        f"{_text(certs[0], 'name', lang)}, {certs[0].issuer} ({certs[0].issue_date:%Y})"
        if certs
        else ""
    )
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
        interests=tuple(ex["interests"]),
        other_education=ex["other_education"],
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


def layout_ok(html: str, base_url: str, font_config: Any | None = None) -> bool:
    """True if the one-pager renders on one page with its text inside the sheet and not overlapping.

    Measures WeasyPrint's boxes (px, 96 dpi): the fixed-height columns overflow into each other
    when a CV has many entries, and entries must keep a minimum gap.

    Args:
        html: Rendered one-pager HTML.
        base_url: Base for relative URLs (fonts, photo).
        font_config: Shared WeasyPrint ``FontConfiguration``, so the fonts are decompressed once.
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
    steps = [(2, False), (1, False), (2, True), (1, True), (0, False), (0, True)]
    for points, tight in steps:
        html = render_html(
            design, make(points), colors, today=today, variant="onepager", tight=tight
        )
        if layout_ok(html, base_url, font_config):
            break
    return html
