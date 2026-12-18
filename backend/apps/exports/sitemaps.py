"""Sitemap definitions for SEO.

Only the radio start page is listed: chapters have no pages of their own.
"""

from __future__ import annotations

from django.contrib.sitemaps import Sitemap


class StaticSitemap(Sitemap):  # type: ignore[type-arg]
    """Top-level public pages."""

    changefreq = "weekly"
    priority = 0.9

    def items(self) -> list[str]:
        return ["/"]

    def location(self, item: str) -> str:
        return item
