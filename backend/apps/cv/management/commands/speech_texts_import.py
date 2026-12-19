"""Import speech texts from JSON (U5): ``{"texts": [{kind, chapter, key, lang, text}]}``.

Missing texts are created as ``draft``; a ``draft`` with another text is updated;
an ``approved`` text with another text is skipped unless ``--force`` (then it is
replaced and goes back to ``draft``); equal texts stay unchanged. Running the
same file twice changes nothing. Any invalid entry aborts the whole import.
"""

from __future__ import annotations

import json
from collections import Counter
from pathlib import Path
from typing import Any

from django.core.management.base import BaseCommand, CommandError, CommandParser
from django.db import transaction

from apps.cv import models
from apps.cv.audio.constants import SPEECH_TEXT_MAX_CHARS
from apps.cv.audio.rules import target_errors


class _DryRunError(Exception):
    """Raised inside the transaction to roll a dry run back."""


def _entry(index: int, raw: Any) -> dict[str, Any]:
    """Validate one entry; raise :class:`CommandError` naming its position."""
    if not isinstance(raw, dict):
        raise CommandError(f"texts[{index}]: expected an object.")
    kind, chapter, key, lang, text = (
        raw.get("kind"),
        raw.get("chapter"),
        raw.get("key") or "",
        raw.get("lang"),
        raw.get("text"),
    )
    valid_chapter = chapter is None or (isinstance(chapter, int) and not isinstance(chapter, bool))
    if (
        not isinstance(kind, str)
        or not isinstance(key, str)
        or not isinstance(lang, str)
        or not isinstance(text, str)
        or not valid_chapter
    ):
        raise CommandError(f"texts[{index}]: kind, key, lang, text must be strings, chapter an id.")
    errors = target_errors(kind, chapter is not None, key, lang)
    if chapter is not None and not models.Chapter.objects.filter(pk=chapter).exists():
        errors["chapter"] = f"Unknown chapter {chapter}."
    text = text.strip()
    if len(text) > SPEECH_TEXT_MAX_CHARS:
        errors["text"] = f"Longer than {SPEECH_TEXT_MAX_CHARS} characters."
    if errors:
        raise CommandError(f"texts[{index}]: {errors}")
    return {"kind": kind, "chapter_id": chapter, "key": key, "lang": lang, "text": text}


def import_texts(entries: list[Any], *, force: bool) -> Counter[str]:
    """Apply the entries (call inside a transaction).

    Args:
        entries: Raw ``texts`` list.
        force: Replace approved texts too (back to draft).

    Returns:
        Counts of ``created``, ``updated``, ``unchanged`` and ``skipped``.

    Raises:
        CommandError: An entry is invalid or a target appears twice.
    """
    counts: Counter[str] = Counter(created=0, updated=0, unchanged=0, skipped=0)
    seen: set[tuple[Any, ...]] = set()
    for index, raw in enumerate(entries):
        entry = _entry(index, raw)
        target = (entry["chapter_id"], entry["kind"], entry["key"], entry["lang"])
        if target in seen:
            raise CommandError(f"texts[{index}]: duplicate target.")
        seen.add(target)
        lookup = (
            {"chapter_id": entry["chapter_id"], "lang": entry["lang"]}
            if entry["chapter_id"] is not None
            else {
                "chapter__isnull": True,
                "kind": entry["kind"],
                "key": entry["key"],
                "lang": entry["lang"],
            }
        )
        existing = models.SpeechText.objects.filter(**lookup).first()
        if existing is None:
            models.SpeechText.objects.create(**entry)
            counts["created"] += 1
        elif existing.text == entry["text"]:
            counts["unchanged"] += 1
        elif existing.status == models.SpeechText.Status.APPROVED and not force:
            counts["skipped"] += 1
        else:
            existing.text = entry["text"]
            existing.status = models.SpeechText.Status.DRAFT
            existing.approved_at = None
            existing.approved_source_hash = ""
            existing.save()
            counts["updated"] += 1
    return counts


class Command(BaseCommand):
    help = "Import speech texts from JSON (new as draft; approved texts only with --force)."

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument("file", help="JSON file with a 'texts' list.")
        parser.add_argument("--dry-run", action="store_true", help="Report only, save nothing.")
        parser.add_argument(
            "--force", action="store_true", help="Replace approved texts (back to draft)."
        )

    def handle(self, *args: Any, **options: Any) -> None:
        try:
            data = json.loads(Path(options["file"]).read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            raise CommandError(f"Cannot read {options['file']}: {exc}") from exc
        entries = data.get("texts") if isinstance(data, dict) else None
        if not isinstance(entries, list):
            raise CommandError('Expected an object with a "texts" list.')
        counts: Counter[str] = Counter()
        try:
            with transaction.atomic():
                counts = import_texts(entries, force=options["force"])
                if options["dry_run"]:
                    raise _DryRunError
        except _DryRunError:
            pass
        prefix = "dry run: " if options["dry_run"] else ""
        self.stdout.write(
            f"{prefix}created={counts['created']} updated={counts['updated']} "
            f"unchanged={counts['unchanged']} skipped={counts['skipped']}"
        )
