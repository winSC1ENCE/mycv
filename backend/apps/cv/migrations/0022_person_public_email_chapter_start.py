"""Person.public_email and Chapter.start normalised to its precision."""

from typing import Any

from django.db import migrations, models

from apps.cv import chapters


def forwards(apps: Any, schema_editor: Any) -> None:
    chapters.normalize_starts(apps)


class Migration(migrations.Migration):

    dependencies = [
        ("cv", "0021_chapter_slug"),
    ]

    operations = [
        migrations.AddField(
            model_name="person",
            name="public_email",
            field=models.EmailField(
                blank=True,
                help_text="Contact address shown to everyone (not masked); empty hides it.",
                max_length=254,
            ),
        ),
        # Reverse: normalised dates stay as they are.
        migrations.RunPython(forwards, migrations.RunPython.noop),
    ]
