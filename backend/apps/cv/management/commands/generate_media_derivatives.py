"""Generate WebP variants and PDF previews for existing media assets (story #120).

New uploads get them automatically (``MediaAsset.save``). Run this once after the
deployment for files uploaded earlier; it is idempotent and skips assets that were
already processed unless ``--force`` is given.
"""

from __future__ import annotations

from typing import Any

from django.core.management.base import BaseCommand, CommandParser

from apps.cv.models import MediaAsset


class Command(BaseCommand):
    help = "Generate missing WebP variants and PDF previews for existing media assets."

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument(
            "--force", action="store_true", help="Regenerate for assets that were processed."
        )

    def handle(self, *args: Any, **options: Any) -> None:
        done = skipped = 0
        for asset in MediaAsset.objects.exclude(file="").order_by("pk"):
            done_before = asset.derived_for == asset.file.name
            # Images processed before #147 still lack the blurred placeholder.
            missing_blur = asset.kind == MediaAsset.Kind.IMAGE and not asset.blur
            if done_before and not missing_blur and not options["force"]:
                skipped += 1
                continue
            asset.refresh_derived()
            done += 1
        self.stdout.write(f"Processed {done} asset(s), skipped {skipped}.")
