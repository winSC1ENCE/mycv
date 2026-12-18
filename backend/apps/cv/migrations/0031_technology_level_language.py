"""Technology level (E1, #158) and the Language model (U3 contract items 1 and 2)."""

import re
from typing import Any

import django.core.validators
from django.db import migrations, models

from apps.cv.chapters import unique_slug

# CEFR label per 1..5 skill level, as in frontend/src/radio/core/profile.ts.
CEFR_BY_LEVEL = {1: "A1", 2: "A2", 3: "B1", 4: "B2", 5: "C2"}
# Separator before a description ("German - native", also with an en or em dash) or "(C2)".
NAME_SUFFIX = re.compile("\\s+[-\u2013\u2014]\\s+|\\s*\\(")
CEFR_IN_NAME = re.compile(r"\(\s*([ABC][12])\s*\)", re.IGNORECASE)
# Language codes by lower-cased name, as in profile.ts; others use the first two letters.
LANGUAGE_CODES = {
    "german": "DE",
    "deutsch": "DE",
    "english": "EN",
    "englisch": "EN",
    "french": "FR",
    "franzoesisch": "FR",
    "französisch": "FR",
    "italian": "IT",
    "italienisch": "IT",
    "spanish": "ES",
    "spanisch": "ES",
}


def _is_language_category(category: Any) -> bool:
    """True for the skill category named "languages" (English or German name)."""
    return "languages" in (category.name.strip().lower(), category.name_de.strip().lower())


def technology_levels_from_skills(apps: Any, schema_editor: Any) -> None:
    """Carry skills over to technologies (level, radio/PDF flag, category).

    Each technology gets the highest level of its linked skills. Technologies of published,
    ``show_in_pdf`` skills outside the languages category take the skill category name when they
    have none. They are only flagged ``show_in_radio`` when no technology is flagged yet (fresh
    database): an existing radio selection (production: 12 curated technologies) stays as it is. Skills without a
    technology become a technology of their own (same name, level and category).
    """
    technology_model = apps.get_model("cv", "Technology")
    skill_model = apps.get_model("cv", "Skill")
    for technology in technology_model.objects.all():
        levels = list(technology.skills.values_list("level", flat=True))
        if levels:
            technology.level = min(5, max(1, max(levels)))
            technology.save(update_fields=["level"])
    skills = (
        skill_model.objects.filter(is_published=True, show_in_pdf=True)
        .select_related("category")
        .order_by("category__order", "order", "id")
    )
    keep_radio_selection = technology_model.objects.filter(show_in_radio=True).exists()
    taken = set(technology_model.objects.values_list("slug", flat=True))
    for skill in skills:
        if _is_language_category(skill.category):
            continue
        level = min(5, max(1, int(skill.level)))
        linked = list(skill.technologies.all())
        if not linked:
            existing = technology_model.objects.filter(name=skill.name).first()
            if existing is None:
                slug = unique_slug(skill.name, taken, fallback="technology", max_length=80)
                taken.add(slug)
                existing = technology_model.objects.create(
                    name=skill.name, slug=slug, level=level, order=skill.order
                )
            linked = [existing]
        for technology in linked:
            if not keep_radio_selection:
                technology.show_in_radio = True
            if not technology.category.strip():
                technology.category = skill.category.name
            technology.save(update_fields=["show_in_radio", "category"])


def _language_parts(skill: Any) -> tuple[str, str, str | None]:
    """Split "German - native (C2)" (any dash) into the bare name, the German name and the CEFR level."""
    match = CEFR_IN_NAME.search(skill.name)
    cefr = match.group(1).upper() if match else None

    def bare(text: str) -> str:
        return NAME_SUFFIX.split(text.strip(), maxsplit=1)[0].strip()

    name = bare(skill.name)
    return name, bare(skill.name_de) or name, cefr


def languages_from_skills(apps: Any, schema_editor: Any) -> None:
    """Create a Language per published, PDF-visible skill of the category "languages"."""
    category_model = apps.get_model("cv", "SkillCategory")
    language_model = apps.get_model("cv", "Language")
    skill_model = apps.get_model("cv", "Skill")
    categories = [c for c in category_model.objects.all() if _is_language_category(c)]
    skills = skill_model.objects.filter(
        category__in=categories, is_published=True, show_in_pdf=True
    ).order_by("order", "id")
    for position, skill in enumerate(skills):
        name, name_de, cefr = _language_parts(skill)
        code = LANGUAGE_CODES.get(name.lower(), name[:2].upper())
        level = min(5, max(1, int(skill.level)))
        language_model.objects.create(
            name=name,
            name_de=name_de,
            code=code,
            cefr=cefr or CEFR_BY_LEVEL[level],
            order=position,
        )


class Migration(migrations.Migration):

    dependencies = [
        ("cv", "0030_drop_legacy_tables"),
    ]

    operations = [
        migrations.AddField(
            model_name="technology",
            name="level",
            field=models.PositiveSmallIntegerField(
                default=3,
                help_text="1-5 proficiency.",
                validators=[
                    django.core.validators.MinValueValidator(1),
                    django.core.validators.MaxValueValidator(5),
                ],
            ),
        ),
        migrations.CreateModel(
            name="Language",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True, primary_key=True, serialize=False, verbose_name="ID"
                    ),
                ),
                ("name", models.CharField(help_text="English name.", max_length=80)),
                ("name_de", models.CharField(blank=True, max_length=80)),
                (
                    "code",
                    models.CharField(
                        help_text="Short code shown in the radio, e.g. DE.",
                        max_length=3,
                        validators=[
                            django.core.validators.RegexValidator(
                                "^[A-Za-z]{2,3}$", "Two or three letters."
                            )
                        ],
                    ),
                ),
                (
                    "cefr",
                    models.CharField(
                        choices=[
                            ("A1", "A1"),
                            ("A2", "A2"),
                            ("B1", "B1"),
                            ("B2", "B2"),
                            ("C1", "C1"),
                            ("C2", "C2"),
                        ],
                        default="B1",
                        max_length=2,
                    ),
                ),
                ("order", models.PositiveIntegerField(db_index=True, default=0)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
            options={"ordering": ["order", "id"]},
        ),
        # Data: reversible as a no-op (the skills stay in the database).
        migrations.RunPython(technology_levels_from_skills, migrations.RunPython.noop),
        migrations.RunPython(languages_from_skills, migrations.RunPython.noop),
    ]
