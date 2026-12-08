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
from rest_framework import serializers

from . import media_access, models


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


class ChapterMediaSerializer(serializers.ModelSerializer[models.ChapterMedia]):
    """Media of a chapter; ``url`` is null when the role needs a key and none was given."""

    id = serializers.IntegerField(source="media_id", read_only=True)
    kind = serializers.CharField(source="media.kind", read_only=True)
    alt_text = serializers.CharField(source="media.alt_text", read_only=True)
    url = serializers.SerializerMethodField()

    class Meta:
        model = models.ChapterMedia
        fields = ["id", "role", "kind", "url", "alt_text"]

    def get_url(self, obj: models.ChapterMedia) -> str | None:
        granted: bool = self.context.get("access_granted", False)
        chapter = obj.chapter
        if (
            obj.role == models.ChapterMedia.Role.COVER
            and chapter.visibility == models.Chapter.Visibility.PUBLIC
        ):
            level = media_access.PUBLIC
        elif chapter.visibility == models.Chapter.Visibility.PRIVATE:
            level = media_access.PRIVATE
        else:
            level = media_access.KEY
        return media_access.media_url(obj.media, access_granted=granted, level=level)


class ChapterCertificateSerializer(serializers.ModelSerializer[models.Certificate]):
    """Certificate of a chapter; it inherits the visibility of the chapter.

    ``url`` is the certificate file: a signed URL with a valid access key
    (certificate files are ``key``, ``private`` in a private chapter), null
    without key or without file.
    """

    url = serializers.SerializerMethodField()

    class Meta:
        model = models.Certificate
        fields = ["id", "name", "name_de", "issuer", "issue_date", "url"]

    def get_url(self, obj: models.Certificate) -> str | None:
        if obj.media is None or not obj.media.is_published or obj.chapter is None:
            return None
        granted: bool = self.context.get("access_granted", False)
        private = obj.chapter.visibility == models.Chapter.Visibility.PRIVATE
        level = media_access.PRIVATE if private else media_access.KEY
        return media_access.media_url(obj.media, access_granted=granted, level=level)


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
