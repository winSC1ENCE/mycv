"""Image credits for third-party images (story #153).

Own images need no credit. Free images (Creative Commons, public domain) are uploaded
and served locally (no hotlinking) and carry author, source and licence; the radio shows
the credit at the image and the privacy page lists all public credits
(``GET /api/media-credits/``).
"""

from __future__ import annotations

from typing import Any
from urllib.parse import urlsplit

from django.db.models import Q
from drf_spectacular.utils import extend_schema
from rest_framework import permissions, serializers
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from . import media_access, models
from .licenses import LICENSE_LABEL, LICENSE_URL, OTHER, OWN


def credit_of(asset: models.MediaAsset) -> dict[str, Any] | None:
    """Return the public credit of an asset, or None for own images.

    Args:
        asset: Stored media asset.

    Returns:
        ``{"author", "source_url", "license", "license_label", "license_url", "modified"}``.
    """
    if asset.license == OWN:
        return None
    other = asset.license == OTHER
    return {
        "author": asset.credit_author,
        "source_url": asset.credit_source_url,
        "license": asset.license,
        "license_label": asset.license_name if other else LICENSE_LABEL[asset.license],
        "license_url": asset.license_url if other else LICENSE_URL[asset.license],
        "modified": asset.credit_modified,
    }


class CreditSerializer(serializers.Serializer[Any]):
    """Credit of one image (schema only)."""

    author = serializers.CharField()
    source_url = serializers.CharField()
    license = serializers.CharField()
    license_label = serializers.CharField()
    license_url = serializers.CharField(allow_blank=True)
    modified = serializers.BooleanField()


class CreditChapterSerializer(serializers.Serializer[Any]):
    """Chapter title of a credit group (schema only)."""

    title = serializers.CharField()
    title_de = serializers.CharField()


class MediaCreditEntrySerializer(serializers.Serializer[Any]):
    """One group of the public credits list (schema only)."""

    credit = CreditSerializer()
    chapters = CreditChapterSerializer(many=True)


def _common_source(urls: list[str]) -> str:
    """Return the source URL shared by a group of credits.

    Args:
        urls: Source URLs of the grouped images, in order of appearance.

    Returns:
        The URL if all are equal, else ``https://<host>/`` if all share one host,
        else the first URL.
    """
    unique = list(dict.fromkeys(urls))
    if len(unique) == 1:
        return unique[0]
    parts = [urlsplit(u) for u in unique]
    hosts = {p.netloc for p in parts}
    if len(hosts) == 1 and parts[0].scheme and parts[0].netloc:
        return f"{parts[0].scheme}://{parts[0].netloc}/"
    return unique[0]


class MediaCreditsView(APIView):
    """Public list of credits of all publicly visible third-party images."""

    permission_classes = [permissions.AllowAny]
    authentication_classes: list[type] = []

    @extend_schema(responses=MediaCreditEntrySerializer(many=True))
    def get(self, request: Request) -> Response:
        """Credits of covers and gallery images of public chapters (not key-only).

        Args:
            request: Anonymous GET; an access key changes nothing.

        Returns:
            Groups of identical credits (author, licence, modified), ordered by first
            appearance (chapter order, then image order); each chapter once per group.
        """
        links = (
            models.ChapterMedia.objects.filter(
                is_published=True,
                media__is_published=True,
                requires_key=False,
                role__in=media_access.PUBLIC_ROLES,
                chapter__is_published=True,
                chapter__visibility=models.Chapter.Visibility.PUBLIC,
            )
            .exclude(Q(media__license=OWN) | Q(media__file=""))
            .select_related("chapter", "media")
            .order_by("chapter__order", "chapter__id", "order", "id")
        )
        seen: set[int] = set()
        groups: dict[tuple[Any, ...], dict[str, Any]] = {}
        for link in links:
            if link.media_id in seen:
                continue
            seen.add(link.media_id)
            credit = credit_of(link.media)
            assert credit is not None  # own images are excluded above
            key = (
                credit["author"],
                credit["license"],
                credit["license_label"],
                credit["license_url"],
                credit["modified"],
            )
            group = groups.setdefault(key, {"credit": credit, "sources": [], "chapters": {}})
            group["sources"].append(credit["source_url"])
            group["chapters"].setdefault(
                link.chapter_id, {"title": link.chapter.title, "title_de": link.chapter.title_de}
            )
        entries = [
            {
                "credit": {**g["credit"], "source_url": _common_source(g["sources"])},
                "chapters": list(g["chapters"].values()),
            }
            for g in groups.values()
        ]
        return Response(entries)
