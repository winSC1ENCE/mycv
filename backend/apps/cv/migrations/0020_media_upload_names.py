"""Randomise names of new media uploads (existing files keep their names)."""

import apps.cv.models
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("cv", "0019_chapter_data"),
    ]

    operations = [
        migrations.AlterField(
            model_name="mediaasset",
            name="file",
            field=models.FileField(upload_to=apps.cv.models.upload_to_random),
        ),
    ]
