"""Radio palette of the person (#48, U3 contract item 7)."""

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("cv", "0031_technology_level_language"),
    ]

    operations = [
        migrations.AddField(
            model_name="person",
            name="radio_palette",
            field=models.CharField(
                default="Aqua Rosa",
                help_text="Colour palette of the radio and web (name from palettes.toml).",
                max_length=40,
            ),
        ),
        migrations.AlterField(
            model_name="person",
            name="pdf_palette",
            field=models.CharField(
                blank=True,
                help_text="Default PDF palette (name from palettes.toml); empty = same as radio_palette.",
                max_length=40,
            ),
        ),
    ]
