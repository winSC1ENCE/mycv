"""DRF views for CV entities — read-only for public, full CRUD for admin/staff."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from django.db.models import ProtectedError, QuerySet
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework import filters, generics, parsers, permissions, status, viewsets
from rest_framework.exceptions import NotFound
from rest_framework.generics import get_object_or_404
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.serializers import BaseSerializer
from rest_framework.settings import api_settings
from rest_framework.views import APIView

from . import models, serializers
from .audio import access as audio_access
from .concurrency import OptimisticLockMixin
from .permissions import IsAdminOrReadOnly

_SerializerClass = type[BaseSerializer[Any]]
#: Query values that switch a boolean filter on.
_TRUE = ("1", "true", "True")
#: Privacy section shown only while the radio audio track is on (migration 0038).
AUDIO_PRIVACY_KEY = "audio"


def _is_staff(request: Request) -> bool:
    return bool(request.user and request.user.is_staff)


def _resolve_access(request: Request) -> bool:
    token = request.query_params.get("key")
    if not token:
        return False
    return models.AccessKey.objects.filter(
        token=token, is_active=True, expires_at__gt=timezone.now()
    ).exists()


def _default_person() -> models.Person | None:
    """The single CV is owned by the first published person.

    Admin create forms don't ask for the FK; this fills it in server-side.
    """
    return models.Person.objects.filter(is_published=True).order_by("order", "id").first()


if TYPE_CHECKING:
    _LookupBase = generics.GenericAPIView[Any]
else:
    _LookupBase = object


class IdOrSlugLookupMixin(_LookupBase):
    """Resolve detail routes by numeric pk OR by slug.

    Admin mutations key by the stable numeric id; public detail GETs use the
    slug. The router's default detail regex matches both.
    """

    def get_object(self) -> Any:
        queryset = self.filter_queryset(self.get_queryset())
        lookup = self.kwargs[self.lookup_url_kwarg or self.lookup_field]
        field = "pk" if str(lookup).isdigit() else self.lookup_field
        obj = get_object_or_404(queryset, **{field: lookup})
        self.check_object_permissions(self.request, obj)
        return obj


class PersonOwnedCreateMixin:
    """Auto-fill the ``person`` FK on POST when the client omits it."""

    def perform_create(self, serializer: BaseSerializer[Any]) -> None:
        person = serializer.validated_data.get("person") or _default_person()
        serializer.save(person=person)


class PersonViewSet(OptimisticLockMixin, viewsets.ModelViewSet[models.Person]):
    """The CV root resource.

    ``GET /api/cv/`` returns the primary published person (not a list).
    Staff can retrieve any person by slug via ``GET /api/cv/<slug>/``.
    """

    queryset = models.Person.objects.prefetch_related(
        "certificates__media",
        "certificates__chapter",
        "social_links",
    )
    serializer_class = serializers.PersonDetailSerializer
    permission_classes = [IsAdminOrReadOnly]
    lookup_field = "slug"

    def get_queryset(self) -> QuerySet[models.Person]:
        qs = super().get_queryset()
        if not _is_staff(self.request):
            qs = qs.filter(is_published=True)
        return qs

    def get_serializer_class(self) -> _SerializerClass:
        if self.action in ("create", "update", "partial_update"):
            return serializers.PersonWriteSerializer
        return serializers.PersonDetailSerializer

    @extend_schema(
        summary="Return the primary published person (first by `order`).",
        responses=serializers.PersonDetailSerializer,
    )
    def list(self, request: Request, *args: object, **kwargs: object) -> Response:
        person = self.get_queryset().first()
        if person is None:
            raise NotFound("No published Person record exists.")
        ctx = {**self.get_serializer_context(), "access_granted": _resolve_access(request)}
        return Response(self.get_serializer(person, context=ctx).data, status=status.HTTP_200_OK)

    def retrieve(self, request: Request, *args: object, **kwargs: object) -> Response:
        person = self.get_object()
        ctx = {**self.get_serializer_context(), "access_granted": _resolve_access(request)}
        return Response(self.get_serializer(person, context=ctx).data, status=status.HTTP_200_OK)


class AdminCvView(APIView):
    """Admin-only CV endpoint that always returns unredacted data.

    Public ``/api/cv/`` still requires a valid ``?key=`` token to unlock
    sensitive fields. The admin SPA uses this endpoint instead so it can
    render real values once the user has logged in.
    """

    permission_classes = [permissions.IsAdminUser]

    @extend_schema(responses=serializers.PersonDetailSerializer)
    def get(self, request: Request) -> Response:
        person = (
            models.Person.objects.prefetch_related(
                "certificates__media",
                "certificates__chapter",
                "social_links",
            )
            .order_by("order", "id")
            .first()
        )
        if person is None:
            raise NotFound("No Person record exists.")
        ctx: dict[str, Any] = {
            "request": request,
            "view": self,
            "access_granted": True,
            "include_private": True,
        }
        data = serializers.PersonDetailSerializer(person, context=ctx).data
        return Response(data, status=status.HTTP_200_OK)


class CertificateViewSet(PersonOwnedCreateMixin, viewsets.ModelViewSet[models.Certificate]):
    queryset = models.Certificate.objects.all()
    permission_classes = [IsAdminOrReadOnly]

    def get_serializer_class(self) -> _SerializerClass:
        if self.action in ("create", "update", "partial_update"):
            return serializers.CertificateWriteSerializer
        return serializers.CertificateSerializer

    def get_queryset(self) -> QuerySet[models.Certificate]:
        """Published ones for the public; staff may filter by ``?chapter=`` and ``?orphans=1``."""
        qs = super().get_queryset()
        if not _is_staff(self.request):
            allowed = [models.Chapter.Visibility.PUBLIC]
            if _resolve_access(self.request):
                allowed.append(models.Chapter.Visibility.KEY)
            return qs.filter(is_published=True, chapter__visibility__in=allowed)
        params = self.request.query_params
        chapter = params.get("chapter")
        if chapter and chapter.isdigit():
            qs = qs.filter(chapter_id=int(chapter))
        if params.get("orphans") in _TRUE:
            qs = qs.filter(chapter__isnull=True)
        return qs

    def get_serializer_context(self) -> dict[str, Any]:
        return {
            **super().get_serializer_context(),
            "access_granted": _resolve_access(self.request) or _is_staff(self.request),
        }


class TechnologyViewSet(IdOrSlugLookupMixin, viewsets.ModelViewSet[models.Technology]):
    queryset = models.Technology.objects.all()
    permission_classes = [IsAdminOrReadOnly]
    lookup_field = "slug"
    filterset_fields = ["category"]

    def get_queryset(self) -> QuerySet[models.Technology]:
        qs = super().get_queryset()
        if not _is_staff(self.request):
            qs = qs.filter(is_published=True)
        return qs

    def get_serializer_class(self) -> _SerializerClass:
        if self.action in ("create", "update", "partial_update"):
            return serializers.TechnologyWriteSerializer
        return serializers.TechnologySerializer


class SkillCategoryViewSet(IdOrSlugLookupMixin, viewsets.ModelViewSet[models.SkillCategory]):
    queryset = models.SkillCategory.objects.all()
    permission_classes = [IsAdminOrReadOnly]
    lookup_field = "slug"

    def get_queryset(self) -> QuerySet[models.SkillCategory]:
        qs = super().get_queryset()
        if not _is_staff(self.request):
            qs = qs.filter(is_published=True)
        return qs

    def get_serializer_class(self) -> _SerializerClass:
        if self.action in ("create", "update", "partial_update"):
            return serializers.SkillCategoryWriteSerializer
        return serializers.SkillCategorySerializer


class SkillViewSet(viewsets.ModelViewSet[models.Skill]):
    queryset = models.Skill.objects.all()
    permission_classes = [IsAdminOrReadOnly]
    filterset_fields = ["category"]

    def get_queryset(self) -> QuerySet[models.Skill]:
        qs = super().get_queryset()
        if not _is_staff(self.request):
            qs = qs.filter(is_published=True)
        return qs

    def get_serializer_class(self) -> _SerializerClass:
        if self.action in ("create", "update", "partial_update"):
            return serializers.SkillWriteSerializer
        return serializers.SkillSerializer


class SocialLinkViewSet(PersonOwnedCreateMixin, viewsets.ModelViewSet[models.SocialLink]):
    queryset = models.SocialLink.objects.all()
    permission_classes = [IsAdminOrReadOnly]

    def get_queryset(self) -> QuerySet[models.SocialLink]:
        qs = super().get_queryset()
        if not _is_staff(self.request):
            qs = qs.filter(is_published=True)
        return qs

    def get_serializer_class(self) -> _SerializerClass:
        if self.action in ("create", "update", "partial_update"):
            return serializers.SocialLinkWriteSerializer
        return serializers.SocialLinkSerializer


@extend_schema_view(
    list=extend_schema(
        parameters=[
            OpenApiParameter(
                "unused",
                OpenApiTypes.BOOL,
                description="1 or true: only files that no chapter, certificate or person uses.",
            )
        ]
    )
)
class MediaAssetViewSet(viewsets.ModelViewSet[models.MediaAsset]):
    """Staff-only media library (#40): ``?kind=``, ``?unused=1`` and ``?search=``."""

    queryset = models.MediaAsset.objects.prefetch_related(
        "chapter_media__chapter", "certificates", "people", "people_funny"
    )
    permission_classes = [permissions.IsAdminUser]
    parser_classes = [parsers.MultiPartParser, parsers.FormParser, parsers.JSONParser]
    # Default backends (django-filter) plus ``?search=``.
    filter_backends = [
        *api_settings.DEFAULT_FILTER_BACKENDS,  # type: ignore[list-item]
        filters.SearchFilter,
    ]
    filterset_fields = ["kind"]
    search_fields = ["file", "alt_text", "credit_author"]

    def get_queryset(self) -> QuerySet[models.MediaAsset]:
        qs = super().get_queryset()
        if self.request.query_params.get("unused") in _TRUE:
            qs = qs.filter(
                chapter_media__isnull=True,
                certificates__isnull=True,
                people__isnull=True,
                people_funny__isnull=True,
            )
        return qs

    def get_serializer_class(self) -> _SerializerClass:
        if self.action in ("create", "update", "partial_update"):
            return serializers.MediaAssetWriteSerializer
        return serializers.MediaAssetAdminSerializer

    @extend_schema(responses={204: None, 409: None})
    def destroy(self, request: Request, *args: object, **kwargs: object) -> Response:
        """Delete a file; 409 while a chapter still uses it."""
        try:
            return super().destroy(request, *args, **kwargs)
        except ProtectedError:
            return Response(
                {"detail": "The file is still used; remove it from its chapters first."},
                status=status.HTTP_409_CONFLICT,
            )


class AccessKeyViewSet(viewsets.ModelViewSet[models.AccessKey]):
    """Staff-only CRUD for access tokens that unlock sensitive CV fields."""

    queryset = models.AccessKey.objects.select_related("person").all()
    permission_classes = [permissions.IsAdminUser]

    def get_serializer_class(self) -> _SerializerClass:
        if self.action in ("create", "update", "partial_update"):
            return serializers.AccessKeyWriteSerializer
        return serializers.AccessKeySerializer

    @extend_schema(responses={204: None, 409: None})
    def destroy(self, request: Request, *args: object, **kwargs: object) -> Response:
        """Delete a key; 409 while it is still active and not expired (revoke it first)."""
        if self.get_object().is_valid:
            return Response(
                {"detail": "The key is still active. Revoke it before deleting."},
                status=status.HTTP_409_CONFLICT,
            )
        return super().destroy(request, *args, **kwargs)


class ReadmeViewSet(PersonOwnedCreateMixin, viewsets.ModelViewSet[models.Readme]):
    """Staff-only CRUD for per-application README documents."""

    queryset = models.Readme.objects.select_related("access_key").all()
    permission_classes = [permissions.IsAdminUser]
    filterset_fields = ["status"]

    def get_serializer_class(self) -> _SerializerClass:
        if self.action in ("create", "update", "partial_update"):
            return serializers.ReadmeWriteSerializer
        return serializers.ReadmeSerializer


class LanguageViewSet(OptimisticLockMixin, viewsets.ModelViewSet[models.Language]):
    """Languages with CEFR level: public read, staff write (``/api/languages/``)."""

    queryset = models.Language.objects.all()
    serializer_class = serializers.LanguageSerializer
    permission_classes = [IsAdminOrReadOnly]


class AdminPrivacySectionViewSet(OptimisticLockMixin, viewsets.ModelViewSet[models.PrivacySection]):
    """Staff-only CRUD for the privacy sections (``/api/admin/privacy-sections/``)."""

    queryset = models.PrivacySection.objects.all()
    serializer_class = serializers.PrivacySectionSerializer
    permission_classes = [permissions.IsAdminUser]


class PublicPrivacySectionListView(generics.ListAPIView[models.PrivacySection]):
    """``GET /api/privacy-sections/``: the visible sections in order (unpaginated)."""

    queryset = models.PrivacySection.objects.filter(is_visible=True)
    serializer_class = serializers.PublicPrivacySectionSerializer
    permission_classes = [permissions.AllowAny]
    authentication_classes: list[type] = []
    pagination_class = None

    def get_queryset(self) -> QuerySet[models.PrivacySection]:
        """Hide the ``audio`` section while both radio audio switches are off (U5)."""
        qs = super().get_queryset()
        person = _default_person()
        if person is None or not audio_access.any_on(person):
            qs = qs.exclude(key=AUDIO_PRIVACY_KEY)
        return qs
