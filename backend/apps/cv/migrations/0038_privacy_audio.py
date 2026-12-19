"""Privacy section "audio" (U5): how the radio audio track is made and delivered.

The public privacy page shows it only while ``Person.radio_audio_show_enabled`` or
``Person.radio_audio_timetravel_enabled`` is on.
"""

from typing import Any

from django.db import migrations
from django.db.models import Max

KEY = "audio"
TITLE = "Audio track"
TITLE_DE = "Sprechspur"
BODY = (
    "If the radio speaks, the audio track was generated in advance with the text-to-speech "
    "service ElevenLabs from texts written by me. The audio files are delivered from this "
    "server. When you play them, no data is sent to ElevenLabs or any other third party. "
    "Sound only starts after you start the radio and can be switched off with the sound "
    "switch."
)
BODY_DE = (
    "Wenn das Radio spricht, wurde die Tonspur vorab mit dem Sprachdienst ElevenLabs aus von "
    "mir verfassten Texten erzeugt. Die Audiodateien werden von diesem Server ausgeliefert. "
    "Beim Abspielen gehen keine Daten an ElevenLabs oder andere Dritte. Ton gibt es erst, "
    "nachdem du das Radio gestartet hast, und der Ton-Schalter schaltet ihn ab."
)


def add_section(apps: Any, schema_editor: Any) -> None:
    """Create the audio section after the existing ones, unless it exists (idempotent)."""
    section_model = apps.get_model("cv", "PrivacySection")
    if section_model.objects.filter(key=KEY).exists():
        return
    highest = section_model.objects.aggregate(top=Max("order"))["top"]
    section_model.objects.create(
        key=KEY,
        title=TITLE,
        title_de=TITLE_DE,
        body=BODY,
        body_de=BODY_DE,
        order=0 if highest is None else highest + 1,
        is_visible=True,
    )


def remove_section(apps: Any, schema_editor: Any) -> None:
    """Reverse: delete the audio section, but only while it still has the texts added here.

    A section that existed before (skipped forward) or was edited since is user data
    and stays.
    """
    apps.get_model("cv", "PrivacySection").objects.filter(
        key=KEY, body=BODY, body_de=BODY_DE
    ).delete()


class Migration(migrations.Migration):

    dependencies = [
        ("cv", "0037_audio"),
    ]

    operations = [
        migrations.RunPython(add_section, remove_section),
    ]
