"""The OpenAPI schema must generate without errors or warnings."""

from __future__ import annotations

import io

from django.core.management import call_command


def test_schema_generates_without_warnings() -> None:
    """``spectacular --fail-on-warn`` raises on any schema error or warning."""
    call_command("spectacular", file="/dev/null", fail_on_warn=True, stderr=io.StringIO())
