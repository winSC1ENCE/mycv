"""Export chapters, station sources and speech texts as JSON for writing texts (U5).

The output is the working basis for drafting speech texts outside the admin.
Private person data (e-mail, phone, address, date of birth, civil status) is
never exported; private chapters are (the file stays with the owner).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from django.core.management.base import BaseCommand, CommandError, CommandParser

from apps.cv import models
from apps.cv.audio.state import primary_person

_CHAPTER_FIELDS = (
    "id",
    "kind",
    "subtype",
    "visibility",
    "title",
    "title_de",
    "organisation",
    "location",
    "start",
    "start_precision",
    "end",
    "end_precision",
    "summary",
    "summary_de",
    "details",
    "details_de",
)
_ROLE_FIELDS = (
    "title",
    "title_de",
    "tagline",
    "tagline_de",
    "radio_summary",
    "radio_summary_de",
)


def _chapter(chapter: models.Chapter) -> dict[str, Any]:
    data: dict[str, Any] = {name: getattr(chapter, name) for name in _CHAPTER_FIELDS}
    for name in ("start", "end"):
        data[name] = data[name].isoformat() if data[name] is not None else None
    data["technologies"] = [tech.name for tech in chapter.technologies.all()]
    return data


def export_data(person: models.Person) -> dict[str, Any]:
    """Build the export document.

    Args:
        person: Owner of the CV.

    Returns:
        ``{"version": 1, "chapters": [...], "stations": {...}, "texts": [...]}``.
    """
    chapters = list(
        models.Chapter.objects.filter(person=person)
        .order_by("order", "id")
        .prefetch_related("technologies")
    )
    role = {"full_name": person.full_name, **{f: getattr(person, f) for f in _ROLE_FIELDS}}
    stack = list(
        models.Technology.objects.filter(show_in_radio=True, is_published=True)
        .order_by("order", "id")
        .values("name", "level", "category")
    )
    links = list(
        models.SocialLink.objects.filter(person=person, is_published=True)
        .order_by("order", "id")
        .values("platform", "label", "url")
    )
    return {
        "version": 1,
        "chapters": [_chapter(chapter) for chapter in chapters],
        "stations": {
            "role": role,
            "stack": stack,
            "exp": [c.pk for c in chapters if c.kind == models.Chapter.Kind.WORK],
            "edu": [c.pk for c in chapters if c.kind == models.Chapter.Kind.EDUCATION],
            "lang": list(models.Language.objects.values("code", "name", "name_de", "cefr")),
            "contact": {"public_email": person.public_email, "links": links},
        },
        "texts": [
            {
                "kind": st.kind,
                "chapter": st.chapter_id,
                "key": st.key,
                "lang": st.lang,
                "text": st.text,
            }
            for st in models.SpeechText.objects.all()
        ],
    }


class Command(BaseCommand):
    help = "Export chapters, station sources and speech texts as JSON (no private person data)."

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument("--output", help="File to write; default stdout.")

    def handle(self, *args: Any, **options: Any) -> None:
        person = primary_person(published_only=False)
        if person is None:
            raise CommandError("No Person record exists.")
        text = json.dumps(export_data(person), ensure_ascii=False, indent=2) + "\n"
        if options["output"]:
            Path(options["output"]).write_text(text, encoding="utf-8")
            self.stdout.write(f"Wrote {options['output']}.")
        else:
            self.stdout.write(text, ending="")
