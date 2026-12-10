"""Image credits for third-party images (story #153).

Own images need no credit. Free images (Creative Commons, public domain) are uploaded
and served locally (no hotlinking) and carry author, source and licence; the radio shows
the credit at the image and the privacy page lists all public credits
(``GET /api/media-credits/``).
"""

from __future__ import annotations

from typing import Any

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


class MediaCreditEntrySerializer(serializers.Serializer[Any]):
    """One entry of the public credits list (schema only)."""

    title = serializers.CharField()
    title_de = serializers.CharField()
    credit = CreditSerializer()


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
            Entries sorted by chapter order, then image order; each asset once.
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
        entries: list[dict[str, Any]] = []
        for link in links:
            if link.media_id in seen:
                continue
            seen.add(link.media_id)
            entries.append(
                {
                    "title": link.chapter.title,
                    "title_de": link.chapter.title_de,
                    "credit": credit_of(link.media),
                }
            )
        return Response(entries)
