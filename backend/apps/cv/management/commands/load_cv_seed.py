"""Idempotently load the curated CV seed JSON into the database.

Usage (the seed holds chapters: work, education, milestone, project, hobby)::

    python manage.py load_cv_seed
    python manage.py load_cv_seed --path /custom/path/seed.json
    python manage.py load_cv_seed --flush
"""

from __future__ import annotations

import datetime as dt
import importlib
import json
from pathlib import Path
from typing import Any

from django.apps import apps as django_apps
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.cv import models

DEFAULT_PATH = Path(__file__).resolve().parents[2] / "fixtures" / "seed.json"


class Command(BaseCommand):
    help = "Load (or reload) the curated CV seed data."

    def add_arguments(self, parser: Any) -> None:
        parser.add_argument("--path", type=Path, default=DEFAULT_PATH)
        parser.add_argument(
            "--flush",
            action="store_true",
            help="Wipe existing CV tables before loading.",
        )

    @transaction.atomic
    def handle(self, *args: Any, **options: Any) -> None:
        path: Path = options["path"]
        if not path.exists():
            raise CommandError(f"Seed file not found: {path}")
        payload = json.loads(path.read_text(encoding="utf-8"))

        if options["flush"]:
            self._flush()

        person = self._upsert_person(payload["person"])
        self._upsert_social_links(person, payload.get("social_links", []))
        tech_by_slug = self._upsert_technologies(payload.get("technologies", []))
        self._upsert_skills(payload.get("skill_categories", []), tech_by_slug)
        self._derive_stack_and_languages()
        chapter_by_key = self._upsert_chapters(person, payload.get("chapters", []), tech_by_slug)
        self._upsert_certificates(person, payload.get("certificates", []), chapter_by_key)

        self.stdout.write(self.style.SUCCESS(f"Seeded CV for {person.full_name}."))

    @staticmethod
    def _flush() -> None:
        for model in (
            models.ChapterMedia,
            models.Chapter,
            models.SocialLink,
            models.Certificate,
            models.Language,
            models.Skill,
            models.SkillCategory,
            models.Technology,
            models.MediaAsset,
            models.Person,
        ):
            model.objects.all().delete()

    @staticmethod
    def _upsert_person(data: dict[str, Any]) -> models.Person:
        person, _ = models.Person.objects.update_or_create(
            slug=data["slug"], defaults={k: v for k, v in data.items() if k != "slug"}
        )
        return person

    @staticmethod
    def _upsert_social_links(person: models.Person, entries: list[dict[str, Any]]) -> None:
        person.social_links.all().delete()
        for order, entry in enumerate(entries):
            models.SocialLink.objects.create(person=person, order=order, **entry)

    @staticmethod
    def _upsert_technologies(entries: list[dict[str, Any]]) -> dict[str, models.Technology]:
        out: dict[str, models.Technology] = {}
        for order, entry in enumerate(entries):
            tech, _ = models.Technology.objects.update_or_create(
                slug=entry["slug"],
                defaults={**{k: v for k, v in entry.items() if k != "slug"}, "order": order},
            )
            out[tech.slug] = tech
        return out

    @staticmethod
    def _upsert_skills(
        categories: list[dict[str, Any]], tech_by_slug: dict[str, models.Technology]
    ) -> None:
        for cat_order, cat in enumerate(categories):
            skills_data = cat.pop("skills", [])
            category, _ = models.SkillCategory.objects.update_or_create(
                slug=cat["slug"],
                defaults={**{k: v for k, v in cat.items() if k != "slug"}, "order": cat_order},
            )
            category.skills.all().delete()
            for skill_order, skill_data in enumerate(skills_data):
                tech_slugs = skill_data.pop("technologies", [])
                skill = models.Skill.objects.create(
                    category=category, order=skill_order, **skill_data
                )
                skill.technologies.set([tech_by_slug[s] for s in tech_slugs if s in tech_by_slug])

    @staticmethod
    def _derive_stack_and_languages() -> None:
        """Fill the radio stack and the languages from the seed skills, as migration 0031 does.

        The seed still describes skills (E1: the admin edits technologies and languages); without
        this step a fresh database has an empty radio stack and no languages.
        """
        migration = importlib.import_module("apps.cv.migrations.0031_technology_level_language")
        models.Language.objects.all().delete()
        migration.technology_levels_from_skills(django_apps, None)
        migration.languages_from_skills(django_apps, None)

    @staticmethod
    def _upsert_chapters(
        person: models.Person,
        entries: list[dict[str, Any]],
        tech_by_slug: dict[str, models.Technology],
    ) -> dict[str, models.Chapter]:
        """Recreate the chapters of ``person``; ``key`` names a chapter for certificates."""
        models.ChapterMedia.objects.filter(chapter__person=person).delete()
        person.chapters.all().delete()
        out: dict[str, models.Chapter] = {}
        for order, raw in enumerate(entries):
            entry = dict(raw)
            tech_slugs = entry.pop("technologies", [])
            link_key = entry.pop("key", None)
            for field in ("start", "end"):  # save() computes with dates, not ISO strings
                if entry.get(field):
                    entry[field] = dt.date.fromisoformat(entry[field])
            chapter = models.Chapter.objects.create(person=person, order=order, **entry)
            chapter.technologies.set([tech_by_slug[s] for s in tech_slugs if s in tech_by_slug])
            if link_key:
                out[link_key] = chapter
        return out

    @staticmethod
    def _upsert_certificates(
        person: models.Person,
        entries: list[dict[str, Any]],
        chapter_by_key: dict[str, models.Chapter],
    ) -> None:
        person.certificates.all().delete()
        for order, raw in enumerate(entries):
            entry = dict(raw)
            chapter_key = entry.pop("chapter_key", None)
            models.Certificate.objects.create(
                person=person,
                order=order,
                chapter=chapter_by_key.get(chapter_key) if chapter_key else None,
                **entry,
            )
