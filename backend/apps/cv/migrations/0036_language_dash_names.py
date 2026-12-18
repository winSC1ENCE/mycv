"""Repair languages carried over by 0031 from skills named with an en or em dash.

0031 only split "German - native" at a plain hyphen. Production names used a long dash, so
the whole text stayed in the name and the code fell back to the first two letters ("GE").
"""

from __future__ import annotations

import importlib
from typing import Any

from django.db import migrations

_0031 = importlib.import_module("apps.cv.migrations.0031_technology_level_language")


def _bare(text: str) -> str:
    return str(_0031.NAME_SUFFIX.split(text.strip(), maxsplit=1)[0].strip())


def repair_language_names(apps: Any, schema_editor: Any) -> None:
    """Strip the description from name and German name; fix a fallback code (e.g. GE -> DE)."""
    language_model = apps.get_model("cv", "Language")
    for language in language_model.objects.all():
        name = _bare(language.name)
        name_de = _bare(language.name_de) or name
        code = language.code
        if code == language.name[:2].upper():  # fallback from 0031, not chosen in the admin
            code = _0031.LANGUAGE_CODES.get(name.lower(), code)
        if (name, name_de, code) != (language.name, language.name_de, language.code):
            language.name, language.name_de, language.code = name, name_de, code
            language.save(update_fields=["name", "name_de", "code", "updated_at"])


class Migration(migrations.Migration):
    dependencies = [("cv", "0035_readme_status")]

    operations = [migrations.RunPython(repair_language_names, migrations.RunPython.noop)]
