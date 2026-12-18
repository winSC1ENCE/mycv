"""Chapter.slug: own slug for project chapters (PDF selection), unique per person."""

from typing import Any

from django.db import migrations, models

from apps.cv.migrations import _legacy_chapters as chapters


def forwards(apps: Any, schema_editor: Any) -> None:
    chapters.fill_project_slugs(apps)


class Migration(migrations.Migration):

    dependencies = [
        ("cv", "0020_media_upload_names"),
    ]

    operations = [
        migrations.AddField(
            model_name="chapter",
            name="slug",
            field=models.SlugField(
                blank=True,
                help_text="Unique per person. Projects: generated from the title if empty.",
                max_length=160,
            ),
        ),
        # Reverse: the column is dropped by AddField, nothing to undo for the data.
        migrations.RunPython(forwards, migrations.RunPython.noop),
        migrations.AddConstraint(
            model_name="chapter",
            constraint=models.UniqueConstraint(
                condition=models.Q(("slug", ""), _negated=True),
                fields=("person", "slug"),
                name="chapter_slug_unique_per_person",
            ),
        ),
    ]
