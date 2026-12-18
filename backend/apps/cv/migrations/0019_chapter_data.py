"""Copy Experience, Education, TimelineEntry, Project and hobbies into Chapter."""

from typing import Any

from django.db import migrations

from apps.cv.migrations import _legacy_chapters as chapters


def forwards(apps: Any, schema_editor: Any) -> None:
    chapters.adopt_legacy(apps)


def backwards(apps: Any, schema_editor: Any) -> None:
    chapters.revert_legacy(apps)


class Migration(migrations.Migration):

    dependencies = [
        ("cv", "0018_chapter_models"),
    ]

    operations = [
        migrations.RunPython(forwards, backwards),
    ]
