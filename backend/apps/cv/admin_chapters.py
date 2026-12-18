"""Staff-only admin REST API for chapters (``/api/admin/chapters/``).

Reads return every field of the public chapter contract
(docs/concept/api-chapters.md) plus ``technology_ids``, ``show_in_pdf`` and the ``private``
visibility. There is no ``is_published`` (U3 E2: "unpublished" is ``private``).
``slug`` is read-only and generated from the title (U3 E3).
The owner is always the default person and cannot be written.
Media management is not part of this API.
"""

from __future__ import annotations

from typing import Any

from django.db.models import F, Prefetch, ProtectedError, QuerySet
from drf_spectacular.utils import extend_schema
from rest_framework import permissions, serializers, status, viewsets
from rest_framework.request import Request
from rest_framework.response import Response

from . import models
from .chapters_api import ChapterSerializer
from .concurrency import OptimisticLockMixin
from .views import _default_person

_Kind = models.Chapter.Kind

#: Allowed ``subtype`` values per ``kind``; every other kind allows only empty.
_SUBTYPES: dict[str, tuple[str, ...]] = {
    _Kind.MILESTONE: ("award", "transition", "other"),
    _Kind.PROJECT: ("code", "woodwork"),
}


class AdminChapterSerializer(ChapterSerializer):
    """Read and write serializer for the admin chapter endpoint."""

    technology_ids = serializers.PrimaryKeyRelatedField(
        source="technologies",
        many=True,
        required=False,
        queryset=models.Technology.objects.all(),
    )

    class Meta(ChapterSerializer.Meta):
        fields = [
            *ChapterSerializer.Meta.fields,
            "technology_ids",
            "show_in_pdf",
            "updated_at",
        ]
        read_only_fields = ["slug", "updated_at"]

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        """Check kind-dependent rules on the merged old and new values."""

        def current(name: str) -> Any:
            if name in attrs:
                return attrs[name]
            return getattr(self.instance, name, None) if self.instance else None

        kind = current("kind")
        subtype = current("subtype") or ""
        start = current("start")
        end = current("end")
        errors: dict[str, str] = {}
        allowed = _SUBTYPES.get(kind, ())
        if subtype and subtype not in allowed:
            errors["subtype"] = (
                f"Subtype '{subtype}' is not allowed for kind '{kind}'. "
                f"Allowed: {', '.join(allowed) if allowed else 'empty'}."
            )
        if start is None and kind != _Kind.HOBBY:
            errors["start"] = "Start is required unless the kind is 'hobby'."
        if start is not None and end is not None and end < start:
            errors["end"] = "End must not be before start."
        if errors:
            raise serializers.ValidationError(errors)
        if self.instance is None and _default_person() is None:
            raise serializers.ValidationError("No published Person exists to own the chapter.")
        return attrs

    def create(self, validated_data: dict[str, Any]) -> models.Chapter:
        """Create the chapter for the default person (not client-writable)."""
        validated_data["person"] = _default_person()
        chapter: models.Chapter = super().create(validated_data)
        return chapter


class AdminChapterViewSet(OptimisticLockMixin, viewsets.ModelViewSet[models.Chapter]):
    """Staff-only CRUD for chapters, filterable by ``kind`` and ``visibility``.

    Updates honour ``expected_updated_at`` (409 ``stale_update``, see
    :mod:`apps.cv.concurrency`).
    """

    permission_classes = [permissions.IsAdminUser]
    serializer_class = AdminChapterSerializer
    filterset_fields = ["kind", "visibility"]

    def get_queryset(self) -> QuerySet[models.Chapter]:
        return models.Chapter.objects.order_by(
            "order", F("start").desc(nulls_last=True), "id"
        ).prefetch_related(
            "technologies",
            "chapter_media__media",
            # Every certificate, published or not: the list badges count what the admin manages.
            Prefetch("certificates", queryset=models.Certificate.objects.select_related("media")),
        )

    def get_serializer_context(self) -> dict[str, Any]:
        return {**super().get_serializer_context(), "access_granted": True}

    @extend_schema(responses={204: None, 409: None})
    def destroy(self, request: Request, *args: object, **kwargs: object) -> Response:
        """Delete a chapter; 409 while media is still attached."""
        try:
            return super().destroy(request, *args, **kwargs)
        except ProtectedError:
            return Response(
                {"detail": "Chapter still has media attached; remove the media first."},
                status=status.HTTP_409_CONFLICT,
            )
