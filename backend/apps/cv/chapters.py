"""Take over legacy CV rows into ``Chapter`` rows (plan step 5, story #35).

The functions work on a model registry (``django.apps.apps`` or the migration
state registry) and use ``get_model`` only, so a data migration can call them
without importing model classes that may change later. They are idempotent
through ``update_or_create`` on ``(legacy_model, legacy_id)``.
"""

from __future__ import annotations

import calendar
import datetime as dt
import tomllib
from pathlib import Path
from typing import Any

from django.utils.text import slugify

EXTRAS_PATH = Path(__file__).resolve().parents[1] / "exports" / "cv_extras.toml"

# Visibility by kind, decision 17 in docs/concept/antworten.md.
VISIBILITY = {
    "work": "public",
    "education": "public",
    "hobby": "public",
    "milestone": "public",
    "project": "key",
}


def end_for_precision(value: dt.date | None, precision: str) -> dt.date | None:
    """Return the stored ``end`` date for a precision.

    Args:
        value: End date as entered [date], or None for ongoing.
        precision: ``year``, ``month`` or ``day``.

    Returns:
        31 December of the year for ``year``, the last day of the month for
        ``month``, the date unchanged for ``day``; None stays None.
    """
    if value is None:
        return None
    if precision == "year":
        return dt.date(value.year, 12, 31)
    if precision == "month":
        return value.replace(day=calendar.monthrange(value.year, value.month)[1])
    return value


def start_for_precision(value: dt.date | None, precision: str) -> dt.date | None:
    """Return the stored ``start`` date for a precision.

    Args:
        value: Start date as entered [date], or None if unknown.
        precision: ``year``, ``month`` or ``day``.

    Returns:
        1 January of the year for ``year``, the 1st of the month for
        ``month``, the date unchanged for ``day``; None stays None.
    """
    if value is None:
        return None
    if precision == "year":
        return dt.date(value.year, 1, 1)
    if precision == "month":
        return value.replace(day=1)
    return value


def normalize_starts(apps: Any) -> int:
    """Normalise ``start`` of all chapters to their precision (data migration 0022).

    Args:
        apps: Model registry offering ``get_model``.

    Returns:
        Number of chapters whose ``start`` changed.
    """
    changed = 0
    for chapter in apps.get_model("cv", "Chapter").objects.exclude(start=None):
        wanted = start_for_precision(chapter.start, chapter.start_precision)
        if wanted != chapter.start:
            chapter.start = wanted
            chapter.save(update_fields=["start"])
            changed += 1
    return changed


def clear_milestone_ends(apps: Any) -> int:
    """Clear ``end`` of all milestones (data migration 0023): a milestone is a date.

    Args:
        apps: Model registry offering ``get_model``.

    Returns:
        Number of milestones whose ``end`` was set before.
    """
    stale = apps.get_model("cv", "Chapter").objects.filter(kind="milestone").exclude(end=None)
    return int(stale.update(end=None, end_precision="month"))


SLUG_MAX_LENGTH = 160


def unique_slug(title: str, taken: set[str]) -> str:
    """Slug from ``title`` that is not in ``taken`` (``-2``, ``-3`` ... appended).

    Args:
        title: Text to slugify; an empty result becomes ``project``.
        taken: Slugs already used by the same person (compared as is).

    Returns:
        A slug of at most 160 characters that is not in ``taken``.
    """
    base = slugify(title)[:SLUG_MAX_LENGTH].strip("-") or "project"
    candidate = base
    number = 2
    while candidate in taken:
        suffix = f"-{number}"
        candidate = f"{base[: SLUG_MAX_LENGTH - len(suffix)]}{suffix}"
        number += 1
    return candidate


def fill_project_slugs(apps: Any) -> int:
    """Give every project chapter without slug one (data migration 0021, idempotent).

    The slug of the adopted legacy ``Project`` row (``legacy_model="project"``,
    ``legacy_id``) is taken over; if that row is gone or the slug is taken by
    another chapter of the person, it is generated from the title.

    Args:
        apps: Model registry offering ``get_model``.

    Returns:
        Number of chapters that received a slug.
    """
    chapter_model = apps.get_model("cv", "Chapter")
    legacy = dict(apps.get_model("cv", "Project").objects.values_list("pk", "slug"))
    taken: dict[int, set[str]] = {}
    for person_id, slug in chapter_model.objects.exclude(slug="").values_list("person_id", "slug"):
        taken.setdefault(person_id, set()).add(slug)
    filled = 0
    pending = chapter_model.objects.filter(kind="project", slug="").order_by("order", "id")
    for chapter in pending:
        used = taken.setdefault(chapter.person_id, set())
        wanted = legacy.get(chapter.legacy_id) if chapter.legacy_model == "project" else None
        slug = wanted if wanted and wanted not in used else unique_slug(chapter.title, used)
        chapter.slug = slug
        chapter.save(update_fields=["slug"])
        used.add(slug)
        filled += 1
    return filled


def load_extras(path: Path | None = None) -> dict[str, Any]:
    """Read ``cv_extras.toml`` (interests per language and short labels).

    Args:
        path: Location of the TOML file; None uses the shipped file.

    Returns:
        Parsed content, or an empty dict if the file is missing.
    """
    path = EXTRAS_PATH if path is None else path
    if not path.exists():
        return {}
    with path.open("rb") as handle:
        return tomllib.load(handle)


def _short(extras: dict[str, Any], key: str, lang: str) -> str:
    """Short label for ``key`` from the ``[short]`` section (string or per-language table)."""
    value = extras.get("short", {}).get(key, "")
    if isinstance(value, dict):
        return str(value.get(lang) or value.get("en") or "")
    return str(value)


def _upsert(apps: Any, legacy_model: str, legacy_id: int, **fields: Any) -> Any:
    chapter_model = apps.get_model("cv", "Chapter")
    end_precision = fields.get("end_precision", "month")
    start_precision = fields.get("start_precision", "month")
    fields["start"] = start_for_precision(fields.get("start"), start_precision)
    fields["end"] = end_for_precision(fields.get("end"), end_precision)
    fields["visibility"] = VISIBILITY[fields["kind"]]
    chapter, _ = chapter_model.objects.update_or_create(
        legacy_model=legacy_model, legacy_id=legacy_id, defaults=fields
    )
    return chapter


def _attach(apps: Any, chapter: Any, media_id: int | None, role: str, order: int = 0) -> None:
    if media_id is None:
        return
    apps.get_model("cv", "ChapterMedia").objects.update_or_create(
        chapter=chapter, media_id=media_id, role=role, defaults={"order": order}
    )


def adopt_legacy(apps: Any, extras: dict[str, Any] | None = None) -> dict[str, int]:
    """Copy Experience, Education, TimelineEntry, Project and hobbies into chapters.

    Args:
        apps: Model registry offering ``get_model``.
        extras: Parsed ``cv_extras.toml``; None loads the shipped file.

    Returns:
        Number of chapters per legacy source (``experience``, ``education``,
        ``timeline``, ``project``, ``hobby``) plus ``project_no_subtype``, the
        projects left without subtype because they have no repository URL.
    """
    extras = load_extras() if extras is None else extras
    counts = {
        "experience": 0,
        "education": 0,
        "timeline": 0,
        "project": 0,
        "hobby": 0,
        "project_no_subtype": 0,
    }

    for exp in apps.get_model("cv", "Experience").objects.all():
        chapter = _upsert(
            apps,
            "experience",
            exp.pk,
            person_id=exp.person_id,
            kind="work",
            title=exp.role,
            title_de=exp.role_de,
            short_title=_short(extras, exp.company, "en"),
            short_title_de=_short(extras, exp.company, "de"),
            organisation=exp.company,
            location=exp.location,
            start=exp.start_date,
            start_precision="month",
            end=exp.end_date,
            end_precision="month",
            details=exp.description,
            details_de=exp.description_de,
            order=exp.order,
            is_published=exp.is_published,
        )
        chapter.technologies.set(exp.technologies.all())
        _attach(apps, chapter, exp.media_id, "attachment")
        counts["experience"] += 1

    for edu in apps.get_model("cv", "Education").objects.all():
        chapter = _upsert(
            apps,
            "education",
            edu.pk,
            person_id=edu.person_id,
            kind="education",
            title=edu.degree,
            title_de=edu.degree_de,
            short_title=_short(extras, edu.institution, "en"),
            short_title_de=_short(extras, edu.institution, "de"),
            organisation=edu.institution,
            location=edu.location,
            start=edu.start_date,
            start_precision="year",
            end=edu.end_date,
            end_precision="year",
            details=edu.description,
            details_de=edu.description_de,
            order=edu.order,
            is_published=edu.is_published,
        )
        chapter.technologies.set(edu.technologies.all())
        _attach(apps, chapter, edu.media_id, "attachment")
        counts["education"] += 1

    for entry in apps.get_model("cv", "TimelineEntry").objects.all():
        _upsert(
            apps,
            "timeline",
            entry.pk,
            person_id=entry.person_id,
            kind="milestone",
            subtype="" if entry.kind == "milestone" else entry.kind,
            title=entry.title,
            title_de=entry.title_de,
            start=entry.date,
            start_precision="day",
            end=None,
            end_precision="day",
            details=entry.description,
            details_de=entry.description_de,
            order=entry.order,
            is_published=entry.is_published,
        )
        counts["timeline"] += 1

    has_slug = any(f.name == "slug" for f in apps.get_model("cv", "Chapter")._meta.get_fields())
    for project in apps.get_model("cv", "Project").objects.all():
        # Projects carry no dates; the creation date anchors them on the timeline.
        slug_fields = {"slug": project.slug} if has_slug else {}
        chapter = _upsert(
            apps,
            "project",
            project.pk,
            person_id=project.person_id,
            kind="project",
            **slug_fields,
            subtype="code" if project.repo_url else "",
            title=project.name,
            title_de=project.name_de,
            start=project.created_at.date(),
            start_precision="day",
            end=None,
            end_precision="day",
            summary=project.summary,
            summary_de=project.summary_de,
            details=project.description,
            details_de=project.description_de,
            url=project.url,
            repo_url=project.repo_url,
            show_in_pdf=project.show_in_pdf,
            order=project.order,
            is_published=project.is_published,
        )
        chapter.technologies.set(project.technologies.all())
        for position, media in enumerate(project.media.all()):
            _attach(apps, chapter, media.pk, "gallery", position)
        counts["project"] += 1
        if not project.repo_url:
            counts["project_no_subtype"] += 1

    person = apps.get_model("cv", "Person").objects.order_by("order", "id").first()
    if person is not None:
        titles_en = extras.get("en", {}).get("interests", [])
        titles_de = extras.get("de", {}).get("interests", [])
        for index, title_en in enumerate(titles_en):
            title_de = titles_de[index] if index < len(titles_de) else ""
            _upsert(
                apps,
                "hobby",
                index,
                person_id=person.pk,
                kind="hobby",
                title=title_en,
                title_de=title_de,
                short_title=_short(extras, title_en, "en"),
                short_title_de=_short(extras, title_de or title_en, "de"),
                start=None,
                start_precision="year",
                end=None,
                end_precision="year",
                order=index,
                is_published=True,
            )
            counts["hobby"] += 1

    link_certificates(apps)
    return counts


def link_certificates(apps: Any) -> None:
    """Set ``Certificate.chapter`` from ``experience`` (first) or ``education``."""
    chapter_model = apps.get_model("cv", "Chapter")
    for cert in apps.get_model("cv", "Certificate").objects.all():
        if cert.experience_id is not None:
            legacy = ("experience", cert.experience_id)
        elif cert.education_id is not None:
            legacy = ("education", cert.education_id)
        else:
            continue
        chapter = chapter_model.objects.filter(legacy_model=legacy[0], legacy_id=legacy[1]).first()
        if chapter is not None and cert.chapter_id != chapter.pk:
            cert.chapter = chapter
            cert.save(update_fields=["chapter"])


def revert_legacy(apps: Any) -> None:
    """Undo :func:`adopt_legacy`: reset certificate links, delete adopted chapters.

    Only chapters with a ``legacy_model`` (and their media rows) are removed;
    chapters entered by hand stay.
    """
    apps.get_model("cv", "Certificate").objects.exclude(chapter=None).update(chapter=None)
    chapter_model = apps.get_model("cv", "Chapter")
    adopted = chapter_model.objects.exclude(legacy_model="")
    apps.get_model("cv", "ChapterMedia").objects.filter(chapter__in=adopted).delete()
    for chapter in adopted:
        chapter.technologies.clear()
    adopted.delete()
