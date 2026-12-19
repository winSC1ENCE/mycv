"""Staff-only audio admin API (contract section 5); all lists are plain arrays."""

from __future__ import annotations

from collections import Counter
from typing import Any

from django.db.models import QuerySet
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.serializers import BaseSerializer
from rest_framework.views import APIView

from apps.cv import models
from apps.cv.concurrency import check_expected_updated_at

from . import planning, repetition, state
from . import serializers as s
from .constants import AUDIO_LANGS
from .hashing import chapter_source_hash


def _person() -> models.Person:
    """The CV owner (first person by order); 404 without one."""
    person = state.primary_person(published_only=False)
    if person is None:
        raise NotFound("No Person record exists.")
    return person


def _texts_data(texts: list[models.SpeechText], person: models.Person) -> list[Any]:
    """Serialize speech texts with one clip query."""
    context = {
        "person": person,
        "clips": state.clips_for(texts, person),
        "latest": state.latest_clips(texts),
    }
    return list(s.SpeechTextSerializer(texts, many=True, context=context).data)


_FILTERS = [
    OpenApiParameter(name, OpenApiTypes.STR, description=text)
    for name, text in (
        ("kind", "chapter, station, intro or outro."),
        ("chapter", "Chapter id."),
        ("key", "Station, intro or outro key."),
        ("lang", "de or en."),
        ("status", "draft or approved."),
    )
]


@extend_schema_view(
    list=extend_schema(parameters=_FILTERS, responses=s.SpeechTextSerializer(many=True)),
    retrieve=extend_schema(responses=s.SpeechTextSerializer),
    create=extend_schema(
        request=s.SpeechTextCreateSerializer,
        responses={201: s.SpeechTextSerializer, 400: s.AudioErrorSerializer},
    ),
    partial_update=extend_schema(
        request=s.SpeechTextPatchSerializer, responses=s.SpeechTextSerializer
    ),
)
class SpeechTextViewSet(viewsets.ModelViewSet[models.SpeechText]):
    """``/api/admin/speech-texts/``: speech texts with derived state and clip."""

    queryset = models.SpeechText.objects.select_related("chapter")
    permission_classes = [permissions.IsAdminUser]
    pagination_class = None
    filter_backends: list[type] = []
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_serializer_class(self) -> type[BaseSerializer[Any]]:
        if self.action == "create":
            return s.SpeechTextCreateSerializer
        if self.action == "partial_update":
            return s.SpeechTextPatchSerializer
        return s.SpeechTextSerializer

    def get_queryset(self) -> QuerySet[models.SpeechText]:
        """Apply the optional filters ``kind``, ``chapter``, ``key``, ``lang``, ``status``."""
        qs = super().get_queryset()
        params = self.request.query_params
        for name in ("kind", "key", "lang", "status"):
            if name in params:
                qs = qs.filter(**{name: params[name]})
        chapter = params.get("chapter")
        if chapter is not None:
            if not chapter.isdigit():
                raise ValidationError({"chapter": "Expected a chapter id."})
            qs = qs.filter(chapter_id=int(chapter))
        return qs

    def _one(self, st: models.SpeechText, code: int = status.HTTP_200_OK) -> Response:
        return Response(_texts_data([st], _person())[0], status=code)

    def list(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        return Response(_texts_data(list(self.get_queryset()), _person()))

    def retrieve(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        return self._one(self.get_object())

    def create(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return self._one(serializer.save(), status.HTTP_201_CREATED)

    def partial_update(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        check_expected_updated_at(request, instance)
        serializer.save()
        instance.refresh_from_db()
        return self._one(instance)

    @extend_schema(
        request=s.ExpectedUpdatedAtSerializer,
        responses={200: s.SpeechTextSerializer, 400: s.AudioErrorSerializer},
    )
    @action(detail=True, methods=["post"])
    def approve(self, request: Request, pk: str | None = None) -> Response:
        """Approve; stores the current chapter source hash (empty text: ``empty_text``)."""
        st = self.get_object()
        check_expected_updated_at(request, st)
        if not st.text.strip():
            raise s.CodedError("empty_text", "An empty text cannot be approved.")
        st.status = models.SpeechText.Status.APPROVED
        st.approved_at = timezone.now()
        st.approved_source_hash = (
            "" if st.chapter is None else chapter_source_hash(st.chapter, st.lang)
        )
        st.save()
        return self._one(st)

    @extend_schema(request=s.ApproveDraftsOptionsSerializer, responses=s.ApproveDraftsSerializer)
    @action(detail=False, methods=["post"], url_path="approve-drafts")
    def approve_drafts(self, request: Request) -> Response:
        """Approve every draft with a text at once (``preview``: only count them)."""
        body = s.ApproveDraftsOptionsSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        drafts = [
            st
            for st in models.SpeechText.objects.filter(
                status=models.SpeechText.Status.DRAFT
            ).select_related("chapter")
            if st.text.strip()
        ]
        if not body.validated_data["preview"]:
            now = timezone.now()
            for st in drafts:
                st.status = models.SpeechText.Status.APPROVED
                st.approved_at = now
                st.approved_source_hash = (
                    "" if st.chapter is None else chapter_source_hash(st.chapter, st.lang)
                )
                st.save()
        return Response({"count": len(drafts), "preview": body.validated_data["preview"]})

    @extend_schema(request=s.ExpectedUpdatedAtSerializer, responses=s.SpeechTextSerializer)
    @action(detail=True, methods=["post"])
    def unapprove(self, request: Request, pk: str | None = None) -> Response:
        """Back to ``draft``."""
        st = self.get_object()
        check_expected_updated_at(request, st)
        st.status = models.SpeechText.Status.DRAFT
        st.approved_at = None
        st.approved_source_hash = ""
        st.save()
        return self._one(st)

    @extend_schema(
        parameters=[OpenApiParameter("lang", OpenApiTypes.STR, description="de or en; omit: both")],
        responses=s.RepetitionReportSerializer,
    )
    @action(detail=False, methods=["get"])
    def repetitions(self, request: Request) -> Response:
        """Repeated sentence openings and word sequences per language."""
        lang = request.query_params.get("lang") or None
        if lang is not None and lang not in AUDIO_LANGS:
            raise ValidationError({"lang": f"Must be one of {list(AUDIO_LANGS)}."})
        results: list[dict[str, Any]] = []
        for current in [lang] if lang else AUDIO_LANGS:
            pairs = models.SpeechText.objects.filter(lang=current).values_list("id", "text")
            results.extend(repetition.check(pairs))
        results.sort(key=lambda r: int(r["id"]))
        return Response({"lang": lang, "results": results})


class AudioSettingsView(APIView):
    """``GET/PATCH /api/admin/audio/settings/``: audio settings of the person."""

    permission_classes = [permissions.IsAdminUser]

    @extend_schema(responses=s.AudioSettingsSerializer)
    def get(self, request: Request) -> Response:
        return Response(s.AudioSettingsSerializer(_person()).data)

    @extend_schema(request=s.AudioSettingsSerializer, responses=s.AudioSettingsSerializer)
    def patch(self, request: Request) -> Response:
        person = _person()
        serializer = s.AudioSettingsSerializer(person, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        check_expected_updated_at(request, person)
        serializer.save()
        return Response(serializer.data)


class AudioSummaryView(APIView):
    """``GET /api/admin/audio/summary/``: counters for the overview and the audio page."""

    permission_classes = [permissions.IsAdminUser]

    @extend_schema(responses=s.AudioSummarySerializer)
    def get(self, request: Request) -> Response:
        person = _person()
        texts = list(models.SpeechText.objects.select_related("chapter"))
        clips = state.clips_for(texts, person)
        counts = Counter(state.speech_state(st, person, clips) for st in texts)
        langs = list(person.radio_audio_langs)
        chapters = models.Chapter.objects.filter(person=person).exclude(
            visibility=models.Chapter.Visibility.PRIVATE
        )
        covered = (
            models.SpeechText.objects.filter(chapter__in=chapters, lang__in=langs)
            .exclude(text="")
            .count()
        )
        used = state.used_hashes(person)
        all_clips = list(models.AudioClip.objects.values_list("text_hash", flat=True))
        return Response(
            {
                "show": person.radio_audio_show_enabled,
                "timetravel": person.radio_audio_timetravel_enabled,
                "langs": langs,
                "counts": {name: counts.get(name, 0) for name in state.STATES},
                "missing": chapters.count() * len(langs) - covered,
                "clips": len(all_clips),
                "orphan_clips": sum(1 for h in all_clips if h not in used),
            }
        )


def _int_param(value: str | None) -> int | None:
    """Parse an optional integer query parameter; invalid input fails the scope check."""
    if not value:
        return None
    try:
        return int(value)
    except ValueError:
        return -1


def _scope(request: Request) -> planning.PlanScope:
    params = request.query_params
    scope = planning.PlanScope(
        kind=params.get("kind") or None,
        chapter_kind=params.get("chapter_kind") or None,
        lang=params.get("lang") or None,
        speech_text=_int_param(params.get("speech_text")),
    )
    errors = planning.scope_errors(scope)
    if errors:
        raise ValidationError(errors)
    return scope


class AudioPlanView(APIView):
    """``GET /api/admin/audio/plan/``: what would be generated, at what cost, and a token."""

    permission_classes = [permissions.IsAdminUser]

    @extend_schema(
        parameters=[
            OpenApiParameter("kind", OpenApiTypes.STR, description="Speech text kind."),
            OpenApiParameter("chapter_kind", OpenApiTypes.STR, description="Chapter kind."),
            OpenApiParameter("lang", OpenApiTypes.STR, description="de or en."),
            OpenApiParameter(
                "speech_text", OpenApiTypes.INT, description="Only this speech text (id)."
            ),
        ],
        responses=s.AudioPlanSerializer,
    )
    def get(self, request: Request) -> Response:
        return Response(planning.plan_payload(planning.build_plan(_person(), _scope(request))))


class AudioGenerateView(APIView):
    """``POST /api/admin/audio/generate/``: generate a confirmed plan.

    One request stops starting new items after :data:`planning.API_TIME_BUDGET`
    seconds (``remaining`` in the answer), so it ends before the worker timeout.
    """

    permission_classes = [permissions.IsAdminUser]

    @extend_schema(
        request=s.AudioGenerateRequestSerializer,
        responses={
            200: s.AudioGenerateResultSerializer,
            400: s.AudioErrorSerializer,
            409: s.AudioErrorSerializer,
            502: s.AudioErrorSerializer,
        },
    )
    def post(self, request: Request) -> Response:
        token = request.data.get("token") if hasattr(request.data, "get") else None
        try:
            scope, hashes = planning.read_token(str(token or ""))
            result = planning.generate(
                _person(), scope, hashes, time_budget=planning.API_TIME_BUDGET
            )
        except planning.GenerateError as exc:
            return Response(exc.as_dict(), status=exc.status)
        return Response(result)


class AudioClipListView(APIView):
    """``GET /api/admin/audio/clips/``: all clips with provenance."""

    permission_classes = [permissions.IsAdminUser]

    @extend_schema(responses=s.AudioClipSerializer(many=True))
    def get(self, request: Request) -> Response:
        used = state.used_hashes(_person())
        clips = models.AudioClip.objects.select_related("speech_text")
        return Response(s.AudioClipSerializer(clips, many=True, context={"used": used}).data)


def _orphans(person: models.Person) -> list[models.AudioClip]:
    used = state.used_hashes(person)
    return [clip for clip in models.AudioClip.objects.order_by("id") if clip.text_hash not in used]


class AudioCleanupView(APIView):
    """``GET/POST /api/admin/audio/cleanup/``: preview and delete orphan clips with files."""

    permission_classes = [permissions.IsAdminUser]

    @extend_schema(responses=s.AudioCleanupPreviewSerializer)
    def get(self, request: Request) -> Response:
        ids = [clip.pk for clip in _orphans(_person())]
        return Response({"count": len(ids), "ids": ids})

    @extend_schema(request=None, responses=s.AudioCleanupResultSerializer)
    def post(self, request: Request) -> Response:
        orphans = _orphans(_person())
        for clip in orphans:
            clip.delete()
        return Response({"deleted": len(orphans)})
