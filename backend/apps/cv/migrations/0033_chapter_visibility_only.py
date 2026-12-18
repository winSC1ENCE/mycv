"""Chapters keep only the visibility (E2) and always have a slug (E3)."""

from typing import Any

from django.db import migrations, models

from apps.cv.chapters import unique_slug


def unpublished_to_private(apps: Any, schema_editor: Any) -> None:
    """``is_published=False`` becomes ``visibility=private``; then every chapter is published."""
    chapter_model = apps.get_model("cv", "Chapter")
    chapter_model.objects.filter(is_published=False).update(visibility="private")
    chapter_model.objects.filter(is_published=False).update(is_published=True)


def fill_slugs(apps: Any, schema_editor: Any) -> None:
    """Give every chapter without a slug one, generated from the title (unique per person)."""
    chapter_model = apps.get_model("cv", "Chapter")
    taken: dict[int, set[str]] = {}
    for person_id, slug in chapter_model.objects.exclude(slug="").values_list("person_id", "slug"):
        taken.setdefault(person_id, set()).add(slug)
    for chapter in chapter_model.objects.filter(slug="").order_by("order", "id"):
        used = taken.setdefault(chapter.person_id, set())
        chapter.slug = unique_slug(chapter.title, used, fallback=chapter.kind)
        used.add(chapter.slug)
        chapter.save(update_fields=["slug"])


class Migration(migrations.Migration):

    dependencies = [
        ("cv", "0032_person_radio_palette"),
    ]

    operations = [
        # Not reversible in detail (the former is_published state is lost): no-op backwards.
        migrations.RunPython(unpublished_to_private, migrations.RunPython.noop),
        migrations.RunPython(fill_slugs, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="chapter",
            name="slug",
            field=models.SlugField(
                blank=True,
                help_text="Unique per person; generated from the title if empty (not client-writable).",
                max_length=160,
            ),
        ),
    ]
