"""Compare the legacy CV tables with the chapters (go-live check, story #35).

Read-only by default. ``--adopt`` runs the idempotent takeover
(:func:`apps.cv.chapters.adopt_legacy`) first and checks again afterwards.
Exit code 0 means everything matches, 1 means at least one deviation.
"""

from __future__ import annotations

import json
import sys
from dataclasses import asdict, dataclass
from typing import Any

from django.apps import apps
from django.core.management.base import BaseCommand, CommandParser

from apps.cv import chapters
from apps.cv.models import (
    Certificate,
    Chapter,
    ChapterMedia,
    Education,
    Experience,
    Person,
    Project,
    TimelineEntry,
)

# legacy source -> (chapter kind, legacy model)
SOURCES: tuple[tuple[str, type[Any], str], ...] = (
    ("experience", Experience, "work"),
    ("education", Education, "education"),
    ("timeline", TimelineEntry, "milestone"),
    ("project", Project, "project"),
)
ADOPT_HINT = "--adopt: adopt_legacy was run (idempotent), the result below is the check afterwards."


@dataclass(frozen=True)
class Check:
    """One comparison for one person.

    Attributes:
        person: Person slug.
        name: Name of the check.
        expected: Expected value (count) or 0 for "must be zero" checks.
        actual: Found value (count).
    """

    person: str
    name: str
    expected: int
    actual: int

    @property
    def ok(self) -> bool:
        """True if ``actual`` equals ``expected``."""
        return self.expected == self.actual


def _media_missing(chapter_media: Any) -> int:
    """Count ChapterMedia rows whose file is empty or absent from the storage."""
    missing = 0
    for row in chapter_media.select_related("media"):
        name = row.media.file.name
        if not name or not row.media.file.storage.exists(name):
            missing += 1
    return missing


def run_checks() -> list[Check]:
    """Compare legacy tables and chapters for every person (no writes).

    Returns:
        All checks in a stable order (person order, then check order).
    """
    extras = chapters.load_extras()
    interests = len(extras.get("en", {}).get("interests", []))
    first = Person.objects.order_by("order", "id").first()
    results: list[Check] = []
    for person in Person.objects.order_by("order", "id"):
        slug = person.slug

        def add(name: str, expected: int, actual: int, slug: str = slug) -> None:
            results.append(Check(slug, name, expected, actual))

        own = Chapter.objects.filter(person=person)
        for source, model, kind in SOURCES:
            legacy_ids = set(model.objects.filter(person=person).values_list("pk", flat=True))
            adopted = own.filter(legacy_model=source)
            adopted_ids = set(adopted.values_list("legacy_id", flat=True))
            add(f"{kind}: chapters", len(legacy_ids), adopted.count())
            add(f"{kind}: legacy_id missing", 0, len(legacy_ids - adopted_ids))
            add(f"{kind}: legacy_id orphaned", 0, len(adopted_ids - legacy_ids))
        add(
            "hobby: chapters", interests if person == first else 0, own.filter(kind="hobby").count()
        )

        add(
            "chapters without start (not hobby)",
            0,
            own.exclude(kind="hobby").filter(start=None).count(),
        )
        if hasattr(Project, "slug"):  # pragma: no branch (field exists since PR #97 is merged)
            add("projects without slug", 0, Project.objects.filter(person=person, slug="").count())

        attachments = Experience.objects.filter(person=person, media__isnull=False).count()
        attachments += Education.objects.filter(person=person, media__isnull=False).count()
        gallery = sum(p.media.count() for p in Project.objects.filter(person=person))
        rows = ChapterMedia.objects.filter(chapter__person=person)
        add("media links: attachment", attachments, rows.filter(role="attachment").count())
        add("media links: gallery", gallery, rows.filter(role="gallery").count())
        add("chapter media without file on storage", 0, _media_missing(rows))

        # Certificates may link to a chapter freely; legacy links must be carried over,
        # and a linked certificate must belong to a chapter of the same person.
        certs = Certificate.objects.filter(person=person)
        add(
            "certificates with legacy link but no chapter",
            0,
            certs.filter(chapter=None).exclude(experience=None, education=None).count(),
        )
        add(
            "certificates linked to a chapter of another person",
            0,
            certs.exclude(chapter=None).exclude(chapter__person=person).count(),
        )

        for kind, visibility in chapters.VISIBILITY.items():
            kind_rows = own.filter(kind=kind)
            add(
                f"visibility {kind}: not {visibility}",
                0,
                kind_rows.exclude(visibility=visibility).count(),
            )
    return results


def render_table(checks: list[Check]) -> str:
    """Format checks as a plain text table.

    Args:
        checks: Result of :func:`run_checks`.

    Returns:
        Table with the columns person, check, expected, found, status.
    """
    header = ("person", "check", "expected", "found", "status")
    body = [
        (c.person, c.name, str(c.expected), str(c.actual), "ok" if c.ok else "DEVIATION")
        for c in checks
    ]
    widths = [max(len(row[i]) for row in [header, *body]) for i in range(len(header))]
    lines = [
        "  ".join(cell.ljust(widths[i]) for i, cell in enumerate(row)) for row in [header, *body]
    ]
    lines.insert(1, "  ".join("-" * w for w in widths))
    return "\n".join(lines)


class Command(BaseCommand):
    """Check that the chapters match the legacy tables."""

    help = "Compare legacy CV tables with chapters. Exit 0 if ok, 1 on deviation."

    def add_arguments(self, parser: CommandParser) -> None:
        """Register ``--json`` and ``--adopt``."""
        parser.add_argument("--json", action="store_true", help="Print the result as JSON.")
        parser.add_argument(
            "--adopt",
            action="store_true",
            help="Run adopt_legacy first (idempotent, writes chapters), then check again.",
        )

    def handle(self, *args: Any, **options: Any) -> None:
        """Run the checks, print the report, exit 1 on any deviation."""
        adopted: dict[str, int] | None = None
        if options["adopt"]:
            adopted = chapters.adopt_legacy(apps)
        checks = run_checks()
        failed = [c for c in checks if not c.ok]
        if options["json"]:
            payload = {
                "ok": not failed,
                "adopted": adopted,
                "checks": [{**asdict(c), "ok": c.ok} for c in checks],
            }
            self.stdout.write(json.dumps(payload, indent=2))
        else:
            if adopted is not None:
                self.stdout.write(ADOPT_HINT)
            self.stdout.write(render_table(checks))
            self.stdout.write("OK" if not failed else f"DEVIATION: {len(failed)} check(s) failed")
        if failed:
            sys.exit(1)
