# Radio audio track (U5): lock of the clip generation (admin page and CLI).

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("cv", "0038_privacy_audio"),
    ]

    operations = [
        migrations.AddField(
            model_name="person",
            name="radio_audio_generating_since",
            field=models.DateTimeField(blank=True, editable=False, null=True),
        ),
    ]
