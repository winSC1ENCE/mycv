"""DRF views for CV entities — read-only for public, full CRUD for admin/staff."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from django.db.models import QuerySet
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import generics, parsers, permissions, status, viewsets
from rest_framework.exceptions import NotFound
from rest_framework.generics import get_object_or_404
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.serializers import BaseSerializer
from rest_framework.views import APIView

from . import models, serializers
from .concurrency import OptimisticLockMixin
from .permissions import IsAdminOrReadOnly

_SerializerClass = type[BaseSerializer[Any]]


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
        "experiences__technologies",
        "experiences__media",
        "educations__media",
        "certificates__media",
        "projects__technologies",
        "projects__media",
        "social_links",
        "timeline_entries",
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
                "experiences__technologies",
                "experiences__media",
                "educations",
                "certificates__media",
                "projects__technologies",
                "projects__media",
                "social_links",
                "timeline_entries",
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


class ExperienceViewSet(PersonOwnedCreateMixin, viewsets.ModelViewSet[models.Experience]):
    queryset = models.Experience.objects.all()
    permission_classes = [IsAdminOrReadOnly]
    filterset_fields = ["company"]

    def get_queryset(self) -> QuerySet[models.Experience]:
        qs = super().get_queryset()
        if not _is_staff(self.request):
            qs = qs.filter(is_published=True)
        return qs

    def get_serializer_class(self) -> _SerializerClass:
        if self.action in ("create", "update", "partial_update"):
            return serializers.ExperienceWriteSerializer
        return serializers.ExperienceSerializer

    def get_serializer_context(self) -> dict[str, Any]:
        return {
            **super().get_serializer_context(),
            "access_granted": _resolve_access(self.request) or _is_staff(self.request),
        }


class EducationViewSet(PersonOwnedCreateMixin, viewsets.ModelViewSet[models.Education]):
    queryset = models.Education.objects.all()
    permission_classes = [IsAdminOrReadOnly]

    def get_queryset(self) -> QuerySet[models.Education]:
        qs = super().get_queryset()
        if not _is_staff(self.request):
            qs = qs.filter(is_published=True)
        return qs

    def get_serializer_class(self) -> _SerializerClass:
        if self.action in ("create", "update", "partial_update"):
            return serializers.EducationWriteSerializer
        return serializers.EducationSerializer

    def get_serializer_context(self) -> dict[str, Any]:
        return {
            **super().get_serializer_context(),
            "access_granted": _resolve_access(self.request) or _is_staff(self.request),
        }


class CertificateViewSet(PersonOwnedCreateMixin, viewsets.ModelViewSet[models.Certificate]):
    queryset = models.Certificate.objects.all()
    permission_classes = [IsAdminOrReadOnly]

    def get_queryset(self) -> QuerySet[models.Certificate]:
        qs = super().get_queryset()
        if not _is_staff(self.request):
            qs = qs.filter(is_published=True)
        return qs

    def get_serializer_class(self) -> _SerializerClass:
        if self.action in ("create", "update", "partial_update"):
            return serializers.CertificateWriteSerializer
        return serializers.CertificateSerializer

    def get_serializer_context(self) -> dict[str, Any]:
        return {
            **super().get_serializer_context(),
            "access_granted": _resolve_access(self.request) or _is_staff(self.request),
        }


class ProjectViewSet(
    IdOrSlugLookupMixin, PersonOwnedCreateMixin, viewsets.ModelViewSet[models.Project]
):
    queryset = models.Project.objects.all()
    permission_classes = [IsAdminOrReadOnly]
    lookup_field = "slug"

    def get_queryset(self) -> QuerySet[models.Project]:
        qs = super().get_queryset()
        if not _is_staff(self.request):
            qs = qs.filter(is_published=True)
        return qs

    def get_serializer_class(self) -> _SerializerClass:
        if self.action in ("create", "update", "partial_update"):
            return serializers.ProjectWriteSerializer
        return serializers.ProjectSerializer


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


class TimelineEntryViewSet(PersonOwnedCreateMixin, viewsets.ModelViewSet[models.TimelineEntry]):
    queryset = models.TimelineEntry.objects.all()
    permission_classes = [IsAdminOrReadOnly]

    def get_queryset(self) -> QuerySet[models.TimelineEntry]:
        qs = super().get_queryset()
        if not _is_staff(self.request):
            qs = qs.filter(is_published=True)
        return qs

    def get_serializer_class(self) -> _SerializerClass:
        if self.action in ("create", "update", "partial_update"):
            return serializers.TimelineEntryWriteSerializer
        return serializers.TimelineEntrySerializer


class MediaAssetViewSet(viewsets.ModelViewSet[models.MediaAsset]):
    queryset = models.MediaAsset.objects.all()
    permission_classes = [permissions.IsAdminUser]
    parser_classes = [parsers.MultiPartParser, parsers.FormParser, parsers.JSONParser]

    def get_serializer_class(self) -> _SerializerClass:
        if self.action in ("create", "update", "partial_update"):
            return serializers.MediaAssetWriteSerializer
        return serializers.MediaAssetSerializer


class AccessKeyViewSet(viewsets.ModelViewSet[models.AccessKey]):
    """Staff-only CRUD for access tokens that unlock sensitive CV fields."""

    queryset = models.AccessKey.objects.select_related("person").all()
    permission_classes = [permissions.IsAdminUser]

    def get_serializer_class(self) -> _SerializerClass:
        if self.action in ("create", "update", "partial_update"):
            return serializers.AccessKeyWriteSerializer
        return serializers.AccessKeySerializer


class ReadmeViewSet(PersonOwnedCreateMixin, viewsets.ModelViewSet[models.Readme]):
    """Staff-only CRUD for per-application README documents."""

    queryset = models.Readme.objects.select_related("access_key").all()
    permission_classes = [permissions.IsAdminUser]

    def get_serializer_class(self) -> _SerializerClass:
        if self.action in ("create", "update", "partial_update"):
            return serializers.ReadmeWriteSerializer
        return serializers.ReadmeSerializer
