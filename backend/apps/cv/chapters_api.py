"""Read serializers for ``chapters`` in ``GET /api/cv/`` (contract: docs/concept/api-chapters.md).

Visibility (decision 17) is decided in one place, :func:`visible_chapters`:
``public`` always, ``key`` only with a valid access key, ``private`` only for
the admin endpoint. Media roles ``attachment`` and ``gallery`` need the key,
``cover`` follows the chapter. File URLs come from
:func:`apps.cv.media_access.media_url` (signed for ``key`` files).
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from django.db.models import F, Prefetch, QuerySet
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from . import media_access, models
from .media_credits import CreditSerializer, credit_of


def visible_chapters(
    person: models.Person, *, access_granted: bool, include_private: bool = False
) -> QuerySet[models.Chapter]:
    """Published chapters of a person that the caller may see, prefetched.

    Args:
        person: Owner of the chapters.
        access_granted: True with a valid access key.
        include_private: True only for the admin endpoint (adds ``private``).

    Returns:
        Chapters sorted by ``order``, then ``start`` descending (null last),
        with technologies and media prefetched (constant query count).
    """
    allowed = [models.Chapter.Visibility.PUBLIC]
    if access_granted:
        allowed.append(models.Chapter.Visibility.KEY)
    if include_private:
        allowed.append(models.Chapter.Visibility.PRIVATE)
    media = models.ChapterMedia.objects.filter(is_published=True, media__is_published=True)
    return (
        models.Chapter.objects.filter(person=person, is_published=True, visibility__in=allowed)
        .order_by("order", F("start").desc(nulls_last=True), "id")
        .prefetch_related(
            "technologies",
            Prefetch("chapter_media", queryset=media.select_related("media")),
            Prefetch(
                "certificates",
                queryset=models.Certificate.objects.filter(is_published=True).select_related(
                    "media"
                ),
            ),
        )
    )


class ChapterTechnologySerializer(serializers.ModelSerializer[models.Technology]):
    class Meta:
        model = models.Technology
        fields = ["slug", "name"]


class ChapterMediaVariantSerializer(serializers.Serializer[Any]):
    """One scaled WebP variant of an image (for ``srcset``)."""

    width = serializers.IntegerField(help_text="Width in pixels.")
    url = serializers.CharField()


class ChapterMediaSerializer(serializers.ModelSerializer[models.ChapterMedia]):
    """Media of a chapter; ``url`` is null when the role needs a key and none was given."""

    id = serializers.IntegerField(source="media_id", read_only=True)
    kind = serializers.CharField(source="media.kind", read_only=True)
    alt_text = serializers.CharField(source="media.alt_text", read_only=True)
    fit = serializers.CharField(source="media.effective_fit", read_only=True)
    focal_x = serializers.FloatField(source="media.focal_x", read_only=True)
    focal_y = serializers.FloatField(source="media.focal_y", read_only=True)
    width = serializers.IntegerField(source="media.width", read_only=True, allow_null=True)
    height = serializers.IntegerField(source="media.height", read_only=True, allow_null=True)
    url = serializers.SerializerMethodField()
    preview_url = serializers.SerializerMethodField()
    variants = serializers.SerializerMethodField()
    blur = serializers.SerializerMethodField()
    credit = serializers.SerializerMethodField()

    class Meta:
        model = models.ChapterMedia
        fields = [
            "id",
            "role",
            "requires_key",
            "blur",
            "credit",
            "kind",
            "url",
            "preview_url",
            "variants",
            "width",
            "height",
            "fit",
            "focal_x",
            "focal_y",
            "alt_text",
        ]

    def _level(self, obj: models.ChapterMedia) -> str:
        chapter = obj.chapter
        if (
            not obj.requires_key
            and obj.role in media_access.PUBLIC_ROLES
            and chapter.visibility == models.Chapter.Visibility.PUBLIC
        ):
            return media_access.PUBLIC
        if chapter.visibility == models.Chapter.Visibility.PRIVATE:
            return media_access.PRIVATE
        return media_access.KEY

    def get_url(self, obj: models.ChapterMedia) -> str | None:
        granted: bool = self.context.get("access_granted", False)
        return media_access.media_url(obj.media, access_granted=granted, level=self._level(obj))

    def get_preview_url(self, obj: models.ChapterMedia) -> str | None:
        """First-page preview of a PDF; same access rules as ``url``."""
        granted: bool = self.context.get("access_granted", False)
        return media_access.preview_url(obj.media, access_granted=granted, level=self._level(obj))

    @extend_schema_field(ChapterMediaVariantSerializer(many=True))
    def get_variants(self, obj: models.ChapterMedia) -> list[dict[str, Any]]:
        """WebP width variants for ``srcset``; empty when not allowed; same rules as ``url``."""
        granted: bool = self.context.get("access_granted", False)
        return media_access.variant_urls(obj.media, access_granted=granted, level=self._level(obj))

    @extend_schema_field(CreditSerializer(allow_null=True))
    def get_credit(self, obj: models.ChapterMedia) -> dict[str, Any] | None:
        """Author, source and licence of a third-party image (#153); null for own images."""
        return credit_of(obj.media)

    def get_blur(self, obj: models.ChapterMedia) -> str | None:
        """Blurred placeholder (data URI) of a key-only photo when ``url`` is null, else null."""
        if not obj.requires_key or not obj.media.blur:
            return None
        granted: bool = self.context.get("access_granted", False)
        level = self._level(obj)
        if level == media_access.PRIVATE or granted:
            return None
        return obj.media.blur


class ChapterCertificateSerializer(serializers.ModelSerializer[models.Certificate]):
    """Certificate of a chapter; it inherits the visibility of the chapter.

    ``url`` is the certificate file: a signed URL with a valid access key
    (certificate files are ``key``, ``private`` in a private chapter), null
    without key or without file.
    """

    url = serializers.SerializerMethodField()
    preview_url = serializers.SerializerMethodField()
    has_file = serializers.SerializerMethodField()

    class Meta:
        model = models.Certificate
        fields = ["id", "name", "name_de", "issuer", "issue_date", "url", "preview_url", "has_file"]

    def _file_level(self, obj: models.Certificate) -> str | None:
        """Access level of the certificate file, None without a published file."""
        if obj.media is None or not obj.media.is_published or obj.chapter is None:
            return None
        private = obj.chapter.visibility == models.Chapter.Visibility.PRIVATE
        return media_access.PRIVATE if private else media_access.KEY

    def get_has_file(self, obj: models.Certificate) -> bool:
        """True if a file exists (the radio shows a locked tile when ``url`` is null)."""
        return obj.media is not None and obj.media.is_published and bool(obj.media.file)

    def get_url(self, obj: models.Certificate) -> str | None:
        level = self._file_level(obj)
        if level is None or obj.media is None:
            return None
        granted: bool = self.context.get("access_granted", False)
        return media_access.media_url(obj.media, access_granted=granted, level=level)

    def get_preview_url(self, obj: models.Certificate) -> str | None:
        """First-page preview of the certificate PDF; same access rules as ``url``."""
        level = self._file_level(obj)
        if level is None or obj.media is None:
            return None
        granted: bool = self.context.get("access_granted", False)
        return media_access.preview_url(obj.media, access_granted=granted, level=level)


class ChapterSerializer(serializers.ModelSerializer[models.Chapter]):
    """One chapter exactly as frozen in docs/concept/api-chapters.md."""

    technologies = ChapterTechnologySerializer(many=True, read_only=True)
    media = ChapterMediaSerializer(source="chapter_media", many=True, read_only=True)
    certificates = ChapterCertificateSerializer(many=True, read_only=True)

    class Meta:
        model = models.Chapter
        fields = [
            "id",
            "kind",
            "subtype",
            "slug",
            "title",
            "title_de",
            "short_title",
            "short_title_de",
            "organisation",
            "location",
            "start",
            "start_precision",
            "end",
            "end_precision",
            "summary",
            "summary_de",
            "details",
            "details_de",
            "visibility",
            "technologies",
            "media",
            "certificates",
            "url",
            "repo_url",
            "order",
        ]


def serialize_chapters(
    person: models.Person, context: Mapping[str, Any], *, include_private: bool = False
) -> list[Any]:
    """Serialized visible chapters for ``context['access_granted']``."""
    granted = bool(context.get("access_granted", False))
    chapters = visible_chapters(person, access_granted=granted, include_private=include_private)
    return list(ChapterSerializer(chapters, many=True, context={"access_granted": granted}).data)
