# Radio audio track (U5 wave 1): person audio settings, SpeechText, AudioClip.

import apps.cv.models
import django.core.validators
import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("cv", "0036_language_dash_names"),
    ]

    operations = [
        migrations.AddField(
            model_name="person",
            name="radio_audio_show_enabled",
            field=models.BooleanField(
                default=False, help_text="Speech of the six stations (Start show)."
            ),
        ),
        migrations.AddField(
            model_name="person",
            name="radio_audio_timetravel_enabled",
            field=models.BooleanField(
                default=False,
                help_text="Speech of the time travel episodes incl. intro and outro (podcast).",
            ),
        ),
        migrations.AddField(
            model_name="person",
            name="radio_audio_langs",
            field=models.JSONField(
                default=apps.cv.models.default_audio_langs,
                help_text='Spoken languages, subset of ["de", "en"].',
                validators=[apps.cv.models.validate_audio_langs],
            ),
        ),
        migrations.AddField(
            model_name="person",
            name="radio_audio_model",
            field=models.CharField(
                default="eleven_v3",
                help_text="ElevenLabs model id.",
                max_length=64,
                validators=[
                    django.core.validators.RegexValidator(
                        "^[a-z0-9_]+$", "Lower-case letters, digits, underscore."
                    )
                ],
            ),
        ),
        migrations.AddField(
            model_name="person",
            name="radio_voice_id",
            field=models.CharField(
                blank=True,
                help_text="ElevenLabs voice id.",
                max_length=64,
                validators=[
                    django.core.validators.RegexValidator(
                        "^[A-Za-z0-9]*$", "Letters and digits only."
                    )
                ],
            ),
        ),
        migrations.CreateModel(
            name="SpeechText",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True, primary_key=True, serialize=False, verbose_name="ID"
                    ),
                ),
                (
                    "kind",
                    models.CharField(
                        choices=[
                            ("chapter", "Chapter"),
                            ("station", "Station"),
                            ("intro", "Intro"),
                            ("outro", "Outro"),
                        ],
                        db_index=True,
                        max_length=16,
                    ),
                ),
                ("key", models.CharField(blank=True, max_length=16)),
                (
                    "lang",
                    models.CharField(choices=[("de", "German"), ("en", "English")], max_length=2),
                ),
                ("text", models.TextField(blank=True, max_length=2000)),
                (
                    "status",
                    models.CharField(
                        choices=[("draft", "Draft"), ("approved", "Approved")],
                        db_index=True,
                        default="draft",
                        max_length=16,
                    ),
                ),
                ("approved_at", models.DateTimeField(blank=True, null=True)),
                ("approved_source_hash", models.CharField(blank=True, max_length=64)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "chapter",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="speech_texts",
                        to="cv.chapter",
                    ),
                ),
            ],
            options={
                "ordering": ["kind", "chapter_id", "key", "lang"],
            },
        ),
        migrations.CreateModel(
            name="AudioClip",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True, primary_key=True, serialize=False, verbose_name="ID"
                    ),
                ),
                ("text_hash", models.CharField(max_length=64, unique=True)),
                ("text", models.TextField(help_text="Exactly the text that was sent.")),
                ("lang", models.CharField(max_length=2)),
                ("voice_id", models.CharField(max_length=64)),
                ("model", models.CharField(max_length=64)),
                ("settings", models.JSONField(help_text="Voice settings that were sent.")),
                ("file", models.FileField(upload_to=apps.cv.models.audio_upload_to)),
                ("characters", models.PositiveIntegerField()),
                ("duration_ms", models.PositiveIntegerField(blank=True, null=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                (
                    "speech_text",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="clips",
                        to="cv.speechtext",
                    ),
                ),
            ],
            options={
                "ordering": ["-created_at"],
            },
        ),
        migrations.AddConstraint(
            model_name="speechtext",
            constraint=models.UniqueConstraint(
                condition=models.Q(("chapter__isnull", False)),
                fields=("chapter", "lang"),
                name="speechtext_unique_chapter",
            ),
        ),
        migrations.AddConstraint(
            model_name="speechtext",
            constraint=models.UniqueConstraint(
                condition=models.Q(("chapter__isnull", True)),
                fields=("kind", "key", "lang"),
                name="speechtext_unique_global",
            ),
        ),
    ]
