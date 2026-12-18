"""Date and slug helpers for ``Chapter`` (precision handling, unique slugs, data migrations).

The functions that take over the old tables into chapters (``adopt_legacy``
and friends) live in ``migrations/_legacy_chapters.py`` since the old tables
are gone (story #174). The helpers here work on a model registry
(``get_model``) where a data migration uses them.
"""

from __future__ import annotations

import calendar
import datetime as dt
from typing import Any

from django.utils.text import slugify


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


def unique_slug(
    title: str,
    taken: set[str],
    *,
    fallback: str = "project",
    max_length: int = SLUG_MAX_LENGTH,
) -> str:
    """Slug from ``title`` that is not in ``taken`` (``-2``, ``-3`` ... appended).

    Args:
        title: Text to slugify; an empty result becomes ``fallback``.
        taken: Slugs already used in the same scope (compared as is).
        fallback: Slug used when ``title`` has no usable characters.
        max_length: Longest slug allowed [characters].

    Returns:
        A slug of at most ``max_length`` characters that is not in ``taken``.
    """
    base = slugify(title)[:max_length].strip("-") or fallback
    candidate = base
    number = 2
    while candidate in taken:
        suffix = f"-{number}"
        candidate = f"{base[: max_length - len(suffix)]}{suffix}"
        number += 1
    return candidate
