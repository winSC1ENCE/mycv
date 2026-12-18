"""Technology level (E1, #158) and the Language model (U3 contract items 1 and 2)."""

from typing import Any

import django.core.validators
from django.db import migrations, models

# CEFR label per 1..5 skill level, as in frontend/src/radio/core/profile.ts.
CEFR_BY_LEVEL = {1: "A1", 2: "A2", 3: "B1", 4: "B2", 5: "C2"}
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


def technology_levels_from_skills(apps: Any, schema_editor: Any) -> None:
    """Set each technology's level to the highest level of its linked skills."""
    technology_model = apps.get_model("cv", "Technology")
    for technology in technology_model.objects.all():
        levels = list(technology.skills.values_list("level", flat=True))
        if levels:
            technology.level = min(5, max(1, max(levels)))
            technology.save(update_fields=["level"])


def languages_from_skills(apps: Any, schema_editor: Any) -> None:
    """Create a Language per skill of the skill category named "languages"."""
    category_model = apps.get_model("cv", "SkillCategory")
    language_model = apps.get_model("cv", "Language")
    skill_model = apps.get_model("cv", "Skill")
    categories = [
        c
        for c in category_model.objects.all()
        if "languages" in (c.name.strip().lower(), c.name_de.strip().lower())
    ]
    skills = skill_model.objects.filter(category__in=categories).order_by("order", "id")
    for position, skill in enumerate(skills):
        name = skill.name.strip()
        code = LANGUAGE_CODES.get(name.lower(), name[:2].upper())
        level = min(5, max(1, int(skill.level)))
        language_model.objects.create(
            name=name,
            name_de=skill.name_de or name,
            code=code,
            cefr=CEFR_BY_LEVEL[level],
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
