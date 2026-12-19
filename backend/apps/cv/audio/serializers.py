"""Serializers of the audio admin API and the public ``audio`` block (contract 3 and 5)."""

from __future__ import annotations

from typing import Any

from django.db import IntegrityError, transaction
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers, status
from rest_framework.exceptions import APIException

from apps.cv import models

from . import state as audio_state
from .constants import AUDIO_LANGS, estimated_seconds
from .hashing import chapter_source_hash
from .rules import target_errors

_LANG_CHOICES = models.SpeechText.Lang.choices


@extend_schema_field(
    {
        "type": "object",
        "additionalProperties": {"oneOf": [{"type": "number"}, {"type": "boolean"}]},
    }
)
class VoiceSettingsField(serializers.DictField):
    """``voice_settings`` sent to ElevenLabs: numbers and flags by name."""


# ---------------------------------------------------------------- public payload


class AudioUrlsSerializer(serializers.Serializer[Any]):
    """Clip URL per language; a missing clip is a missing key."""

    de = serializers.CharField(required=False)
    en = serializers.CharField(required=False)


class RadioAudioSerializer(serializers.Serializer[Any]):
    """``audio`` block of ``GET /api/cv/`` (null when both audio switches are off)."""

    show = serializers.BooleanField(help_text="Station speech on (Start show).")
    timetravel = serializers.BooleanField(
        help_text="Time travel speech on (chapters, intro, outro)."
    )
    langs = serializers.ListField(child=serializers.ChoiceField(choices=_LANG_CHOICES))
    stations = serializers.DictField(child=AudioUrlsSerializer(), help_text="Key = station id.")
    chapters = serializers.DictField(
        child=AudioUrlsSerializer(), help_text="Key = chapter id as string."
    )
    intro = serializers.DictField(
        child=AudioUrlsSerializer(), help_text="Key = all or a time-travel lane."
    )
    outro = AudioUrlsSerializer()
    durations = serializers.DictField(
        child=serializers.IntegerField(),
        help_text="Key = clip URL, value = length of the clip [ms] (known lengths only).",
    )


# ---------------------------------------------------------------- admin: speech texts


class AudioClipBriefSerializer(serializers.Serializer[Any]):
    """Clip of the current hash of a speech text."""

    id = serializers.IntegerField()
    url = serializers.CharField()
    created_at = serializers.DateTimeField()
    duration_ms = serializers.IntegerField(allow_null=True)


def _clip_url(clip: models.AudioClip) -> str:
    """Plain URL of a clip (staff sessions may open every level)."""
    return str(clip.file.url)


class ApproveDraftsOptionsSerializer(serializers.Serializer[Any]):
    """Body of ``approve-drafts``: ``preview`` only counts, nothing changes."""

    preview = serializers.BooleanField(default=False)


class ApproveDraftsSerializer(serializers.Serializer[Any]):
    """Answer of ``approve-drafts``: number of drafts (approved unless ``preview``)."""

    count = serializers.IntegerField()
    preview = serializers.BooleanField()


class AudioMatchSerializer(serializers.Serializer[Any]):
    """Does the radio have a clip for the text as it is now (``AudioMatch``)?"""

    match = serializers.ChoiceField(choices=list(audio_state.AUDIO_MATCHES))
    differs = serializers.ListField(
        child=serializers.ChoiceField(choices=list(audio_state.AUDIO_DIFFS))
    )


def _brief(clip: models.AudioClip | None) -> dict[str, Any] | None:
    if clip is None:
        return None
    return AudioClipBriefSerializer(
        {
            "id": clip.pk,
            "url": _clip_url(clip),
            "created_at": clip.created_at,
            "duration_ms": clip.duration_ms,
        }
    ).data


class SpeechTextSerializer(serializers.ModelSerializer[models.SpeechText]):
    """Read form of a speech text (``SpeechText``).

    Context: ``person`` (owner), ``clips`` (clip by hash, from
    :func:`apps.cv.audio.state.clips_for`) and ``latest`` (newest clip by speech
    text id, from :func:`apps.cv.audio.state.latest_clips`).
    """

    chapter_title = serializers.SerializerMethodField()
    state = serializers.SerializerMethodField()
    source_hash = serializers.SerializerMethodField()
    characters = serializers.SerializerMethodField()
    estimated_seconds = serializers.SerializerMethodField()
    clip = serializers.SerializerMethodField()
    audio = serializers.SerializerMethodField()

    class Meta:
        model = models.SpeechText
        fields = [
            "id",
            "kind",
            "chapter",
            "chapter_title",
            "key",
            "lang",
            "text",
            "status",
            "state",
            "approved_at",
            "approved_source_hash",
            "source_hash",
            "characters",
            "estimated_seconds",
            "clip",
            "audio",
            "updated_at",
        ]
        read_only_fields = fields

    def _clip(self, obj: models.SpeechText) -> models.AudioClip | None:
        clips: dict[str, models.AudioClip] = self.context["clips"]
        return clips.get(audio_state.current_hash(obj, self.context["person"]))

    def get_chapter_title(self, obj: models.SpeechText) -> str:
        """Chapter title in the text language (fallback EN); empty for other kinds."""
        if obj.chapter is None:
            return ""
        return (obj.chapter.title_de if obj.lang == "de" else "") or obj.chapter.title

    @extend_schema_field(serializers.ChoiceField(choices=list(audio_state.STATES)))
    def get_state(self, obj: models.SpeechText) -> str:
        clips: dict[str, models.AudioClip] = self.context["clips"]
        return audio_state.speech_state(obj, self.context["person"], clips)

    def get_source_hash(self, obj: models.SpeechText) -> str:
        """Current hash of the chapter source; empty for other kinds."""
        return "" if obj.chapter is None else chapter_source_hash(obj.chapter, obj.lang)

    def get_characters(self, obj: models.SpeechText) -> int:
        return len(obj.text)

    def get_estimated_seconds(self, obj: models.SpeechText) -> float:
        """``characters / 15`` with one decimal [s]."""
        return estimated_seconds(len(obj.text))

    @extend_schema_field(AudioClipBriefSerializer(allow_null=True))
    def get_clip(self, obj: models.SpeechText) -> dict[str, Any] | None:
        """Clip of the current hash, or null."""
        return _brief(self._clip(obj))

    @extend_schema_field(AudioMatchSerializer)
    def get_audio(self, obj: models.SpeechText) -> dict[str, Any]:
        """Whether the clip fits the current text, voice, model and settings."""
        latest: dict[int, models.AudioClip] = self.context["latest"]
        return audio_state.audio_match(
            obj, self.context["person"], self._clip(obj), latest.get(obj.pk)
        )


class CodedError(APIException):
    """400 answer with a machine readable ``code`` (not wrapped in lists)."""

    status_code = status.HTTP_400_BAD_REQUEST

    def __init__(self, code: str, detail: str) -> None:
        super().__init__({"code": code, "detail": detail})


class DuplicateSpeechTextError(CodedError):
    """A text for this target and language exists already (``{"code": "duplicate"}``)."""

    def __init__(self) -> None:
        super().__init__("duplicate", "A text for this target and language exists.")


class SpeechTextCreateSerializer(serializers.ModelSerializer[models.SpeechText]):
    """Create a speech text (always ``draft``); the text is trimmed."""

    chapter = serializers.PrimaryKeyRelatedField(
        queryset=models.Chapter.objects.all(), required=False, allow_null=True
    )
    key = serializers.CharField(required=False, allow_blank=True, max_length=16)
    lang = serializers.ChoiceField(choices=_LANG_CHOICES)

    class Meta:
        model = models.SpeechText
        fields = ["kind", "chapter", "key", "lang", "text"]
        # The conditional unique constraints are checked in validate() (code "duplicate").
        validators: list[Any] = []

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        """Check the target rules and refuse duplicates."""
        attrs["key"] = attrs.get("key", "")
        attrs["text"] = attrs.get("text", "").strip()
        chapter = attrs.get("chapter")
        errors = target_errors(attrs["kind"], chapter is not None, attrs["key"], attrs["lang"])
        if errors:
            raise serializers.ValidationError(errors)
        same = models.SpeechText.objects.filter(lang=attrs["lang"])
        if chapter is not None:
            same = same.filter(chapter=chapter)
        else:
            same = same.filter(chapter__isnull=True, kind=attrs["kind"], key=attrs["key"])
        if same.exists():
            raise DuplicateSpeechTextError
        return attrs

    def create(self, validated_data: dict[str, Any]) -> models.SpeechText:
        """Insert; a concurrent duplicate also answers ``duplicate``."""
        try:
            with transaction.atomic():
                return super().create(validated_data)
        except IntegrityError:
            raise DuplicateSpeechTextError from None


def _text(value: Any) -> str:
    """Compare form of a target field (None and empty are equal)."""
    return "" if value is None else str(value)


class SpeechTextPatchSerializer(serializers.ModelSerializer[models.SpeechText]):
    """Change the text; changing an approved text sets it back to ``draft``."""

    expected_updated_at = serializers.CharField(
        write_only=True,
        required=False,
        help_text="``updated_at`` the client loaded (ISO 8601 with offset); 409 if stale.",
    )

    class Meta:
        model = models.SpeechText
        fields = ["text", "expected_updated_at"]

    #: Fixed after create; a change answers 400 with a field error.
    READ_ONLY = ("kind", "chapter", "key", "lang")

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        """Refuse changes of the target; trim the text; drop the lock token."""
        attrs.pop("expected_updated_at", None)
        instance = self.instance
        assert isinstance(instance, models.SpeechText)
        stored = {
            "kind": instance.kind,
            "chapter": instance.chapter_id,
            "key": instance.key,
            "lang": instance.lang,
        }
        errors = {
            name: "Read-only after create."
            for name in self.READ_ONLY
            if name in self.initial_data and _text(self.initial_data[name]) != _text(stored[name])
        }
        if errors:
            raise serializers.ValidationError(errors)
        if "text" in attrs:
            attrs["text"] = attrs["text"].strip()
        return attrs

    def update(self, instance: models.SpeechText, validated_data: dict[str, Any]) -> Any:
        """Save; a changed text of an approved speech text goes back to draft."""
        text = validated_data.get("text", instance.text)
        if text != instance.text and instance.status == models.SpeechText.Status.APPROVED:
            validated_data.update(
                status=models.SpeechText.Status.DRAFT, approved_at=None, approved_source_hash=""
            )
        return super().update(instance, validated_data)


class ExpectedUpdatedAtSerializer(serializers.Serializer[Any]):
    """Body of approve and unapprove."""

    expected_updated_at = serializers.CharField(required=False)


class RepetitionWarningSerializer(serializers.Serializer[Any]):
    type = serializers.ChoiceField(choices=[("opening", "opening"), ("sequence", "sequence")])
    phrase = serializers.CharField()
    other_ids = serializers.ListField(child=serializers.IntegerField())


class RepetitionResultSerializer(serializers.Serializer[Any]):
    id = serializers.IntegerField()
    warnings = RepetitionWarningSerializer(many=True)


class RepetitionReportSerializer(serializers.Serializer[Any]):
    lang = serializers.ChoiceField(choices=_LANG_CHOICES, allow_null=True)
    results = RepetitionResultSerializer(many=True)


# ---------------------------------------------------------------- admin: settings, summary


class AudioSettingsSerializer(serializers.ModelSerializer[models.Person]):
    """Audio settings of the person (``/api/admin/audio/settings/``)."""

    radio_audio_langs = serializers.ListField(
        child=serializers.ChoiceField(choices=_LANG_CHOICES), allow_empty=False
    )
    expected_updated_at = serializers.CharField(
        write_only=True,
        required=False,
        help_text="``updated_at`` the client loaded (ISO 8601 with offset); 409 if stale.",
    )

    class Meta:
        model = models.Person
        fields = [
            "radio_audio_show_enabled",
            "radio_audio_timetravel_enabled",
            "radio_voice_id",
            "radio_audio_model",
            "radio_audio_langs",
            "updated_at",
            "expected_updated_at",
        ]
        read_only_fields = ["updated_at"]

    def validate_radio_audio_langs(self, value: list[str]) -> list[str]:
        """No duplicates; stored in the order de before en."""
        if len(set(value)) != len(value):
            raise serializers.ValidationError("Duplicate language.")
        return [lang for lang in AUDIO_LANGS if lang in value]

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        """Drop the lock token (the view checks it)."""
        attrs.pop("expected_updated_at", None)
        return attrs


class StateCountsSerializer(serializers.Serializer[Any]):
    draft = serializers.IntegerField()
    approved = serializers.IntegerField()
    generated = serializers.IntegerField()
    stale = serializers.IntegerField()


class AudioSummarySerializer(serializers.Serializer[Any]):
    show = serializers.BooleanField()
    timetravel = serializers.BooleanField()
    langs = serializers.ListField(child=serializers.ChoiceField(choices=_LANG_CHOICES))
    counts = StateCountsSerializer()
    missing = serializers.IntegerField(
        help_text="Non-private chapter x enabled language without a non-empty speech text."
    )
    clips = serializers.IntegerField()
    orphan_clips = serializers.IntegerField()


# ---------------------------------------------------------------- admin: plan, generate, clips


class AudioPlanItemSerializer(serializers.Serializer[Any]):
    speech_text_id = serializers.IntegerField()
    kind = serializers.ChoiceField(choices=models.SpeechText.Kind.choices)
    chapter = serializers.IntegerField(allow_null=True)
    key = serializers.CharField(allow_blank=True)
    lang = serializers.ChoiceField(choices=_LANG_CHOICES)
    label = serializers.CharField()  # type: ignore[assignment]
    characters = serializers.IntegerField()
    text_hash = serializers.CharField()


class AudioPlanSerializer(serializers.Serializer[Any]):
    voice_id = serializers.CharField(allow_blank=True)
    model = serializers.CharField()
    settings = VoiceSettingsField()
    ready = serializers.BooleanField()
    problems = serializers.ListField(
        child=serializers.ChoiceField(
            choices=[("no_voice_id", "no_voice_id"), ("no_api_key", "no_api_key")]
        )
    )
    api_key_present = serializers.BooleanField()
    items = AudioPlanItemSerializer(many=True)
    count = serializers.IntegerField()
    characters = serializers.IntegerField()
    estimated_seconds = serializers.FloatField()
    cached = serializers.IntegerField()
    price_per_1k_chars = serializers.FloatField(allow_null=True)
    currency = serializers.CharField()
    estimated_cost = serializers.FloatField(allow_null=True)
    token = serializers.CharField()


class AudioGenerateRequestSerializer(serializers.Serializer[Any]):
    token = serializers.CharField()


class GeneratedClipSerializer(serializers.Serializer[Any]):
    speech_text_id = serializers.IntegerField()
    clip_id = serializers.IntegerField()
    text_hash = serializers.CharField()
    characters = serializers.IntegerField()


class AudioGenerateResultSerializer(serializers.Serializer[Any]):
    generated = GeneratedClipSerializer(many=True)
    count = serializers.IntegerField()
    characters = serializers.IntegerField()
    remaining = serializers.IntegerField(
        help_text="Plan items left for a next run (the run stopped at its time budget)."
    )


class AudioErrorSerializer(serializers.Serializer[Any]):
    """Error answer of the audio endpoints (``code`` is machine readable)."""

    code = serializers.CharField()
    detail = serializers.CharField(required=False)
    generated = GeneratedClipSerializer(many=True, required=False)


class AudioClipSerializer(serializers.ModelSerializer[models.AudioClip]):
    """Clip with provenance (``AudioClip``); context ``used`` = hashes in use."""

    label = serializers.SerializerMethodField()  # type: ignore[assignment]
    url = serializers.SerializerMethodField()
    orphan = serializers.SerializerMethodField()
    lang = serializers.ChoiceField(choices=_LANG_CHOICES, read_only=True)
    settings = VoiceSettingsField(read_only=True)

    class Meta:
        model = models.AudioClip
        fields = [
            "id",
            "speech_text",
            "label",
            "text",
            "lang",
            "voice_id",
            "model",
            "settings",
            "text_hash",
            "characters",
            "duration_ms",
            "created_at",
            "url",
            "orphan",
        ]
        read_only_fields = fields

    def get_label(self, obj: models.AudioClip) -> str:
        """``chapter:<id>``, ``station:<key>``, ``intro:<key>``, ``outro``; empty without text."""
        return "" if obj.speech_text is None else obj.speech_text.label

    def get_url(self, obj: models.AudioClip) -> str:
        return _clip_url(obj)

    def get_orphan(self, obj: models.AudioClip) -> bool:
        """True if no speech text uses this clip any more."""
        used: set[str] = self.context["used"]
        return obj.text_hash not in used


class AudioCleanupPreviewSerializer(serializers.Serializer[Any]):
    count = serializers.IntegerField()
    ids = serializers.ListField(child=serializers.IntegerField())


class AudioCleanupResultSerializer(serializers.Serializer[Any]):
    deleted = serializers.IntegerField()
