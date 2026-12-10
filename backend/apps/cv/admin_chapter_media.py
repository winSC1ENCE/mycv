"""Staff-only media management for chapters (``/api/admin/chapters/<id>/media/``).

``GET`` lists the links of a chapter, ``POST`` links an existing ``MediaAsset``
(``media_id``) or uploads a new file (multipart ``file``, optional ``alt_text``,
``role``). ``PATCH`` changes ``role``, ``order`` or the asset ``alt_text`` of one
link; ``DELETE`` removes only the link, never the asset or its file.

Cover rule: a chapter has at most one ``cover``. Setting a new cover (on create
or ``PATCH``) turns the previous cover into ``gallery``; it is never a 400.

Uploads: extension allow-list (png, jpg, jpeg, gif, webp = image; pdf =
document) and a size limit of :data:`MAX_UPLOAD_BYTES` (10 MiB). ``kind`` is
derived from the extension, not from client input. Public API contract for the
read side: docs/concept/api-chapters.md. Access levels: media_access.py.
"""

from __future__ import annotations

import posixpath
from typing import Any, Final

from django.db import transaction
from django.db.models import Max
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import parsers, permissions, serializers, status
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from . import media_access, models
from .licenses import LICENSE_CHOICES, credit_errors

_Role = models.ChapterMedia.Role
_Kind = models.MediaAsset.Kind

#: Maximum accepted upload size in bytes (10 MiB).
MAX_UPLOAD_BYTES: Final = 10 * 1024 * 1024

#: Allowed upload extensions (lower case, with dot) and the resulting kind.
ALLOWED_EXTENSIONS: Final[dict[str, str]] = {
    ".png": _Kind.IMAGE,
    ".jpg": _Kind.IMAGE,
    ".jpeg": _Kind.IMAGE,
    ".gif": _Kind.IMAGE,
    ".webp": _Kind.IMAGE,
    ".pdf": _Kind.DOCUMENT,
}


class ChapterMediaAssetSerializer(serializers.ModelSerializer[models.MediaAsset]):
    """Asset part of a link; ``url`` is signed because the caller is staff."""

    url = serializers.SerializerMethodField()
    preview_url = serializers.SerializerMethodField()
    effective_fit = serializers.CharField(read_only=True)

    class Meta:
        model = models.MediaAsset
        fields = [
            "id",
            "kind",
            "url",
            "preview_url",
            "alt_text",
            "fit",
            "effective_fit",
            "focal_x",
            "focal_y",
            "license",
            "credit_author",
            "credit_source_url",
            "license_name",
            "license_url",
            "credit_modified",
        ]

    def get_preview_url(self, obj: models.MediaAsset) -> str | None:
        """Signed URL of the PDF first-page preview (staff access)."""
        return media_access.preview_url(obj, access_granted=True)

    def get_url(self, obj: models.MediaAsset) -> str | None:
        """Plain URL for public files, signed URL otherwise (staff access)."""
        return media_access.media_url(obj, access_granted=True)


class ChapterMediaLinkSerializer(serializers.ModelSerializer[models.ChapterMedia]):
    """Read serializer of one chapter/media link."""

    media = ChapterMediaAssetSerializer(read_only=True)

    class Meta:
        model = models.ChapterMedia
        fields = ["id", "role", "requires_key", "order", "media"]


class ChapterMediaCreateSerializer(serializers.Serializer[Any]):
    """Input of ``POST``: either ``media_id`` or a ``file`` upload."""

    media_id = serializers.PrimaryKeyRelatedField(
        queryset=models.MediaAsset.objects.all(), required=False
    )
    file = serializers.FileField(required=False)
    alt_text = serializers.CharField(max_length=255, required=False, allow_blank=True)
    role = serializers.ChoiceField(choices=_Role.choices, default=_Role.ATTACHMENT)
    requires_key = serializers.BooleanField(default=False)
    order = serializers.IntegerField(min_value=0, required=False)

    def validate_file(self, value: Any) -> Any:
        """Check extension allow-list and size limit."""
        extension = posixpath.splitext(value.name or "")[1].lower()
        if extension not in ALLOWED_EXTENSIONS:
            allowed = ", ".join(sorted(ALLOWED_EXTENSIONS))
            raise serializers.ValidationError(f"File type not allowed. Allowed: {allowed}.")
        if value.size > MAX_UPLOAD_BYTES:
            raise serializers.ValidationError(
                f"File too large (maximum {MAX_UPLOAD_BYTES // (1024 * 1024)} MiB)."
            )
        return value

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        """Require exactly one of ``media_id`` and ``file``; reject duplicates."""
        has_media = "media_id" in attrs
        has_file = "file" in attrs
        if has_media == has_file:
            raise serializers.ValidationError("Send exactly one of 'media_id' or 'file'.")
        chapter: models.Chapter = self.context["chapter"]
        if has_media and chapter.chapter_media.filter(media=attrs["media_id"]).exists():
            raise serializers.ValidationError({"media_id": "Media is already linked."})
        return attrs


class ChapterMediaUpdateSerializer(serializers.Serializer[Any]):
    """Input of ``PATCH``: ``role``, ``requires_key``, ``order``; asset ``alt_text``, fit, focus."""

    fit = serializers.ChoiceField(choices=models.MediaAsset.Fit.choices, required=False)
    focal_x = serializers.FloatField(min_value=0.0, max_value=1.0, required=False)
    focal_y = serializers.FloatField(min_value=0.0, max_value=1.0, required=False)
    role = serializers.ChoiceField(choices=_Role.choices, required=False)
    requires_key = serializers.BooleanField(required=False)
    order = serializers.IntegerField(min_value=0, required=False)
    alt_text = serializers.CharField(max_length=255, required=False, allow_blank=True)
    # Credit of a third-party image (#153); checked together with the stored values.
    license = serializers.ChoiceField(choices=LICENSE_CHOICES, required=False)
    credit_author = serializers.CharField(max_length=200, required=False, allow_blank=True)
    credit_source_url = serializers.URLField(max_length=500, required=False, allow_blank=True)
    license_name = serializers.CharField(max_length=100, required=False, allow_blank=True)
    license_url = serializers.URLField(max_length=500, required=False, allow_blank=True)
    credit_modified = serializers.BooleanField(required=False)


CREDIT_FIELDS = (
    "license",
    "credit_author",
    "credit_source_url",
    "license_name",
    "license_url",
    "credit_modified",
)


def _demote_other_covers(link: models.ChapterMedia) -> None:
    """Turn every other cover of the link's chapter into ``gallery``."""
    models.ChapterMedia.objects.filter(chapter=link.chapter, role=_Role.COVER).exclude(
        pk=link.pk
    ).update(role=_Role.GALLERY)


class AdminChapterMediaListView(APIView):
    """List and add media of a chapter (staff only)."""

    permission_classes = [permissions.IsAdminUser]
    parser_classes = [parsers.MultiPartParser, parsers.FormParser, parsers.JSONParser]

    @extend_schema(responses=ChapterMediaLinkSerializer(many=True))
    def get(self, request: Request, chapter_id: int) -> Response:
        """Return the links of a chapter sorted by ``order``."""
        chapter = get_object_or_404(models.Chapter, pk=chapter_id)
        links = chapter.chapter_media.select_related("media").order_by("order", "id")
        return Response(ChapterMediaLinkSerializer(links, many=True).data)

    @extend_schema(
        request=ChapterMediaCreateSerializer, responses={201: ChapterMediaLinkSerializer}
    )
    @transaction.atomic
    def post(self, request: Request, chapter_id: int) -> Response:
        """Link an existing asset or upload a new one; returns the new link."""
        chapter = get_object_or_404(models.Chapter, pk=chapter_id)
        serializer = ChapterMediaCreateSerializer(data=request.data, context={"chapter": chapter})
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if "file" in data:
            upload = data["file"]
            extension = posixpath.splitext(upload.name)[1].lower()
            asset = models.MediaAsset.objects.create(
                file=upload,
                kind=ALLOWED_EXTENSIONS[extension],
                alt_text=data.get("alt_text", ""),
            )
        else:
            asset = data["media_id"]
            if "alt_text" in data:
                asset.alt_text = data["alt_text"]
                asset.save(update_fields=["alt_text", "updated_at"])
        order = data.get("order")
        if order is None:
            top = chapter.chapter_media.aggregate(top=Max("order"))["top"]
            order = 0 if top is None else top + 1
        link = models.ChapterMedia.objects.create(
            chapter=chapter,
            media=asset,
            role=data["role"],
            requires_key=data["requires_key"],
            order=order,
        )
        if link.role == _Role.COVER:
            _demote_other_covers(link)
        return Response(ChapterMediaLinkSerializer(link).data, status=status.HTTP_201_CREATED)


class AdminChapterMediaDetailView(APIView):
    """Change or unlink one media link of a chapter (staff only)."""

    permission_classes = [permissions.IsAdminUser]

    def _link(self, chapter_id: int, pk: int) -> models.ChapterMedia:
        return get_object_or_404(
            models.ChapterMedia.objects.select_related("media", "chapter"),
            pk=pk,
            chapter_id=chapter_id,
        )

    @extend_schema(request=ChapterMediaUpdateSerializer, responses=ChapterMediaLinkSerializer)
    @transaction.atomic
    def patch(self, request: Request, chapter_id: int, pk: int) -> Response:
        """Update ``role``, ``requires_key``, ``order`` and/or the ``alt_text`` of the asset."""
        link = self._link(chapter_id, pk)
        serializer = ChapterMediaUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        credit = {f: data.get(f, getattr(link.media, f)) for f in CREDIT_FIELDS}
        errors = credit_errors(
            credit["license"],
            credit["credit_author"],
            credit["credit_source_url"],
            credit["license_name"],
            credit["license_url"],
        )
        if errors:
            raise serializers.ValidationError(errors)
        if "role" in data:
            link.role = data["role"]
        if "requires_key" in data:
            link.requires_key = data["requires_key"]
        if "order" in data:
            link.order = data["order"]
        link.save()
        if link.role == _Role.COVER:
            _demote_other_covers(link)
        fields = ("alt_text", "fit", "focal_x", "focal_y", *CREDIT_FIELDS)
        changed = [f for f in fields if f in data]
        if changed:
            for field in changed:
                setattr(link.media, field, data[field])
            link.media.save(update_fields=[*changed, "updated_at"])
        return Response(ChapterMediaLinkSerializer(link).data)

    @extend_schema(responses={204: None})
    def delete(self, request: Request, chapter_id: int, pk: int) -> Response:
        """Remove only the link; the asset and its file stay."""
        self._link(chapter_id, pk).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
