"""Milestones are dates, not ranges: clear their ``end``."""

from typing import Any

from django.db import migrations

from apps.cv import chapters


def forwards(apps: Any, schema_editor: Any) -> None:
    chapters.clear_milestone_ends(apps)


class Migration(migrations.Migration):

    dependencies = [
        ("cv", "0022_person_public_email_chapter_start"),
    ]

    operations = [
        # Reverse: the cleared ends are not restored.
        migrations.RunPython(forwards, migrations.RunPython.noop),
    ]
