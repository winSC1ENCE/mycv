# Radio audio track (U5): fill the duration of clips generated before it was stored.

from typing import Any

from django.db import migrations

from apps.cv.audio.constants import clip_duration_ms


def fill_durations(apps: Any, schema_editor: Any) -> None:
    """Set ``duration_ms`` from the file size; clips without a readable file stay null."""
    clip_model = apps.get_model("cv", "AudioClip")
    for clip in clip_model.objects.filter(duration_ms__isnull=True):
        try:
            size = clip.file.size
        except OSError, ValueError:
            continue
        clip.duration_ms = clip_duration_ms(size)
        clip.save(update_fields=["duration_ms"])


class Migration(migrations.Migration):

    dependencies = [
        ("cv", "0039_audio_generate_lock"),
    ]

    operations = [
        migrations.RunPython(fill_durations, migrations.RunPython.noop),
    ]
