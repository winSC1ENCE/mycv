"""DRF serializers for CV entities.

The :class:`PersonDetailSerializer` returns a fully nested payload so the
frontend can render the whole CV from a single ``GET /api/cv/`` call.
Individual entity endpoints exist for admin/filter usage in later phases.

Write serializers (``*WriteSerializer``) are flat with FK fields as IDs,
used by admin ``create``/``update``/``partial_update`` actions.
"""

from __future__ import annotations

from typing import Any

from django.db.models import Prefetch
from django.utils import timezone
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from . import media_access, models
from .audio.access import audio_payload
from .audio.serializers import RadioAudioSerializer
from .chapters_api import ChapterSerializer, serialize_chapters
from .licenses import credit_errors


class MediaAssetSerializer(serializers.ModelSerializer[models.MediaAsset]):
    url = serializers.SerializerMethodField()

    class Meta:
        model = models.MediaAsset
        fields = ["id", "url", "alt_text", "kind", "order"]

    def get_url(self, obj: models.MediaAsset) -> str:
        """Plain URL for public files, signed URL for key files, else ``""``."""
        request = self.context.get("request")
        granted = bool(self.context.get("access_granted", False)) or bool(
            request is not None and request.user.is_staff
        )
        return media_access.media_url(obj, access_granted=granted) or ""


class MediaAssetWriteSerializer(serializers.ModelSerializer[models.MediaAsset]):
    class Meta:
        model = models.MediaAsset
        fields = [
            "id",
            "file",
            "alt_text",
            "kind",
            "fit",
            "focal_x",
            "focal_y",
            "license",
            "credit_author",
            "credit_source_url",
            "license_name",
            "license_url",
            "credit_modified",
            "order",
            "is_published",
        ]

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        """Require author and source for third-party images (merged with the stored values)."""
        current = self.instance

        def value(name: str, default: str) -> str:
            return str(attrs.get(name, getattr(current, name, default)))

        errors = credit_errors(
            value("license", "own"),
            value("credit_author", ""),
            value("credit_source_url", ""),
            value("license_name", ""),
            value("license_url", ""),
        )
        if errors:
            raise serializers.ValidationError(errors)
        return attrs


class MediaUsageSerializer(serializers.Serializer[Any]):
    """Where a media file is used (chapter, certificate or person)."""

    type = serializers.ChoiceField(choices=["chapter", "certificate", "person"])
    id = serializers.IntegerField()
    label = serializers.CharField()  # type: ignore[assignment]
    chapter_id = serializers.IntegerField(
        required=False, allow_null=True, help_text="Certificates only: the chapter they belong to."
    )


class MediaAssetAdminSerializer(MediaAssetSerializer):
    """Admin read payload of the media library: details plus where the file is used (#40)."""

    usage = serializers.SerializerMethodField()

    class Meta(MediaAssetSerializer.Meta):
        fields = [
            *MediaAssetSerializer.Meta.fields,
            "is_published",
            "fit",
            "focal_x",
            "focal_y",
            "width",
            "height",
            "license",
            "credit_author",
            "credit_source_url",
            "license_name",
            "license_url",
            "credit_modified",
            "usage",
            "created_at",
            "updated_at",
        ]

    @extend_schema_field(MediaUsageSerializer(many=True))
    def get_usage(self, obj: models.MediaAsset) -> list[dict[str, Any]]:
        """Chapters, certificates and people that use the file (one entry per link)."""
        usage: list[dict[str, Any]] = [
            {"type": "chapter", "id": link.chapter_id, "label": link.chapter.title}
            for link in obj.chapter_media.all()
        ]
        usage += [
            {
                "type": "certificate",
                "id": cert.pk,
                "label": cert.name,
                "chapter_id": cert.chapter_id,
            }
            for cert in obj.certificates.all()
        ]
        people = [*obj.people.all(), *obj.people_funny.all()]
        usage += [{"type": "person", "id": p.pk, "label": p.full_name} for p in people]
        return usage


class TechnologySerializer(serializers.ModelSerializer[models.Technology]):
    class Meta:
        model = models.Technology
        fields = ["id", "name", "slug", "category", "level", "order", "show_in_radio"]


class SkillSerializer(serializers.ModelSerializer[models.Skill]):
    technologies = TechnologySerializer(many=True, read_only=True)

    class Meta:
        model = models.Skill
        fields = ["id", "name", "name_de", "level", "technologies", "order", "show_in_pdf"]


class SkillCategorySerializer(serializers.ModelSerializer[models.SkillCategory]):
    skills = SkillSerializer(many=True, read_only=True)

    class Meta:
        model = models.SkillCategory
        fields = ["id", "name", "name_de", "slug", "skills", "order"]


class CertificateSerializer(serializers.ModelSerializer[models.Certificate]):
    technologies = TechnologySerializer(many=True, read_only=True)
    media = MediaAssetSerializer(read_only=True)

    class Meta:
        model = models.Certificate
        fields = [
            "id",
            "chapter",
            "name",
            "name_de",
            "issuer",
            "issue_date",
            "description",
            "description_de",
            "technologies",
            "media",
            "order",
            "is_published",
        ]

    def to_representation(self, instance: models.Certificate) -> Any:
        data = super().to_representation(instance)
        granted: bool = self.context.get("access_granted", False)
        if not granted and data.get("media"):
            data["media"]["url"] = ""
        return data


class SocialLinkSerializer(serializers.ModelSerializer[models.SocialLink]):
    class Meta:
        model = models.SocialLink
        fields = ["id", "platform", "label", "url", "order"]


_REDACTED: dict[str, Any] = {
    "email": "***@***.***",
    "phone": "••• ••• ••••",
    "address": "••• ••• ••• •••",
    "zivilstand": "•••••",
    "zivilstand_de": "•••••",
    "date_of_birth": None,
}


PALETTE_TOKENS = ("accent", "work", "school", "life", "bg", "surface", "ink", "muted")


class StackEntrySerializer(serializers.ModelSerializer[models.Technology]):
    """A technology of the radio Stack station."""

    class Meta:
        model = models.Technology
        fields = ["name", "level", "category"]


class PublicLanguageSerializer(serializers.ModelSerializer[models.Language]):
    class Meta:
        model = models.Language
        fields = ["code", "name", "name_de", "cefr"]


class RadioPaletteSerializer(serializers.Serializer[Any]):
    """Colour tokens of the radio palette."""

    name = serializers.CharField()
    accent = serializers.CharField()
    work = serializers.CharField()
    school = serializers.CharField()
    life = serializers.CharField()
    bg = serializers.CharField()
    surface = serializers.CharField()
    ink = serializers.CharField()
    muted = serializers.CharField()


class PersonDetailSerializer(serializers.ModelSerializer[models.Person]):
    """Full CV payload returned by ``GET /api/cv/``."""

    photo = MediaAssetSerializer(read_only=True)
    photo_funny = MediaAssetSerializer(read_only=True)
    full_name = serializers.CharField(read_only=True)
    certificates = serializers.SerializerMethodField()
    social_links = SocialLinkSerializer(many=True, read_only=True)
    skill_categories = serializers.SerializerMethodField()
    chapters = serializers.SerializerMethodField()
    stack = serializers.SerializerMethodField()
    languages = serializers.SerializerMethodField()
    palette = serializers.SerializerMethodField()
    audio = serializers.SerializerMethodField()

    class Meta:
        model = models.Person
        fields = [
            "id",
            "slug",
            "first_name",
            "last_name",
            "full_name",
            "title",
            "title_de",
            "email",
            "public_email",
            "phone",
            "location",
            "address",
            "zivilstand",
            "zivilstand_de",
            "date_of_birth",
            "summary",
            "summary_de",
            "tagline",
            "tagline_de",
            "radio_summary",
            "radio_summary_de",
            "imprint",
            "imprint_de",
            "photo",
            "photo_funny",
            "active_funny_theme",
            "pdf_design",
            "pdf_variant",
            "radio_palette",
            "pdf_palette",
            "updated_at",
            "certificates",
            "social_links",
            "skill_categories",
            "chapters",
            "stack",
            "languages",
            "palette",
            "audio",
        ]

    @extend_schema_field(RadioAudioSerializer(allow_null=True))
    def get_audio(self, obj: models.Person) -> dict[str, Any] | None:
        """Clip URLs of the radio audio track; null when audio is off (U5)."""
        return audio_payload(
            obj,
            access_granted=bool(self.context.get("access_granted", False)),
            include_private=bool(self.context.get("include_private", False)),
        )

    @extend_schema_field(CertificateSerializer(many=True))
    def get_certificates(self, obj: models.Person) -> list[Any]:
        """Published certificates of chapters the caller may see (visibility of the chapter).

        Orphans (no chapter) and certificates of ``private`` chapters stay hidden, except for
        the admin endpoint (``include_private``); ``key`` chapters need a valid access key.
        """
        granted = bool(self.context.get("access_granted", False))
        include_private = bool(self.context.get("include_private", False))
        allowed = {models.Chapter.Visibility.PUBLIC}
        if granted:
            allowed.add(models.Chapter.Visibility.KEY)
        if include_private:
            allowed.add(models.Chapter.Visibility.PRIVATE)
        certificates = [
            c
            for c in obj.certificates.all()
            if c.is_published and c.chapter is not None and c.chapter.visibility in allowed
        ]
        return list(CertificateSerializer(certificates, many=True, context=self.context).data)

    @extend_schema_field(StackEntrySerializer(many=True))
    def get_stack(self, _obj: models.Person) -> list[Any]:
        """Technologies flagged for the radio, in admin order."""
        qs = models.Technology.objects.filter(show_in_radio=True, is_published=True)
        return StackEntrySerializer(qs.order_by("order", "id"), many=True).data  # type: ignore[return-value]

    @extend_schema_field(PublicLanguageSerializer(many=True))
    def get_languages(self, _obj: models.Person) -> list[Any]:
        return PublicLanguageSerializer(models.Language.objects.all(), many=True).data  # type: ignore[return-value]

    @extend_schema_field(RadioPaletteSerializer())
    def get_palette(self, obj: models.Person) -> dict[str, str]:
        """Colour tokens of the radio palette (falls back to the default palette)."""
        from apps.exports import cv_design  # lazy: cv_design imports the models

        name = obj.radio_palette if obj.radio_palette in cv_design.palettes() else None
        name = name or cv_design.DEFAULT_PALETTE
        return {"name": name, **{k: cv_design.palettes()[name][k] for k in PALETTE_TOKENS}}

    @extend_schema_field(ChapterSerializer(many=True))
    def get_chapters(self, obj: models.Person) -> list[Any]:
        return serialize_chapters(
            obj, self.context, include_private=bool(self.context.get("include_private", False))
        )

    def get_skill_categories(self, _obj: models.Person) -> list[Any]:
        qs = (
            models.SkillCategory.objects.filter(is_published=True)
            .prefetch_related(
                Prefetch("skills", queryset=models.Skill.objects.filter(is_published=True)),
                Prefetch(
                    "skills__technologies",
                    queryset=models.Technology.objects.filter(is_published=True),
                ),
            )
            .order_by("order", "id")
        )
        return SkillCategorySerializer(qs, many=True).data  # type: ignore[return-value]

    def to_representation(self, instance: models.Person) -> Any:
        data = super().to_representation(instance)
        granted: bool = self.context.get("access_granted", False)
        data["access_granted"] = granted
        if not granted:
            for key, placeholder in _REDACTED.items():
                data[key] = placeholder
        return data


# ---------------------------------------------------------------------------
# Write serializers — flat, FK fields as IDs, used for admin mutations
# ---------------------------------------------------------------------------


class PersonWriteSerializer(serializers.ModelSerializer[models.Person]):
    class Meta:
        model = models.Person
        fields = [
            "id",
            "slug",
            "first_name",
            "last_name",
            "title",
            "title_de",
            "email",
            "public_email",
            "phone",
            "location",
            "address",
            "zivilstand",
            "zivilstand_de",
            "date_of_birth",
            "summary",
            "summary_de",
            "tagline",
            "tagline_de",
            "radio_summary",
            "radio_summary_de",
            "imprint",
            "imprint_de",
            "photo",
            "photo_funny",
            "active_funny_theme",
            "pdf_design",
            "pdf_variant",
            "radio_palette",
            "pdf_palette",
            "order",
            "is_published",
            "updated_at",
        ]
        read_only_fields = ["updated_at"]

    def validate_radio_palette(self, value: str) -> str:
        """The radio palette must be one of ``palettes.toml``."""
        from apps.exports import cv_design  # lazy: cv_design imports the models

        if value not in cv_design.palettes():
            raise serializers.ValidationError(f"Must be one of {sorted(cv_design.palettes())}.")
        return value

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        """Check the PDF defaults as a whole (partial updates merge with the stored values)."""
        from apps.exports import cv_design  # lazy: cv_design imports the models

        current = self.instance
        values = {
            name: attrs.get(name, getattr(current, name, default))
            for name, default in (
                ("pdf_design", "a"),
                ("pdf_variant", "onepager"),
                ("pdf_palette", ""),
            )
        }
        errors = cv_design.check_choice(
            values["pdf_design"], values["pdf_variant"], values["pdf_palette"]
        )
        if errors:
            raise serializers.ValidationError({f"pdf_{k}": v for k, v in errors.items()})
        return attrs


class AccessKeySerializer(serializers.ModelSerializer[models.AccessKey]):
    is_valid = serializers.BooleanField(read_only=True)  # type: ignore[assignment]

    class Meta:
        model = models.AccessKey
        fields = [
            "id",
            "person",
            "token",
            "label",
            "expires_at",
            "is_active",
            "created_at",
            "is_valid",
        ]
        read_only_fields = ["token", "created_at", "is_valid"]


class AccessKeyWriteSerializer(serializers.ModelSerializer[models.AccessKey]):
    class Meta:
        model = models.AccessKey
        fields = ["id", "person", "token", "label", "expires_at", "is_active"]
        read_only_fields = ["token"]
        extra_kwargs = {"label": {"required": True, "allow_blank": False}}


class ReadmeSerializer(serializers.ModelSerializer[models.Readme]):
    """Read payload for a README, including resolved placeholder values.

    ``access_url``/``expires_display``/``updated_display`` are computed so the
    frontend preview substitutes the same ``{{placeholder}}`` tokens the PDF
    backend does, keeping preview and export identical.
    """

    access_url = serializers.SerializerMethodField()
    expires_display = serializers.SerializerMethodField()
    updated_display = serializers.SerializerMethodField()

    class Meta:
        model = models.Readme
        fields = [
            "id",
            "name",
            "status",
            "content",
            "content_de",
            "version",
            "letter_content",
            "letter_content_de",
            "letter_reference",
            "access_key",
            "access_url",
            "expires_display",
            "updated_display",
            "order",
            "is_published",
            "created_at",
            "updated_at",
        ]

    def get_access_url(self, obj: models.Readme) -> str:
        if obj.access_key is None:
            return ""
        request = self.context.get("request")
        base = request.build_absolute_uri("/") if request is not None else "/"
        return f"{base}?key={obj.access_key.token}"

    def get_expires_display(self, obj: models.Readme) -> str:
        if obj.access_key is None:
            return ""
        return timezone.localtime(obj.access_key.expires_at).strftime("%d.%m.%Y %H:%M")

    def get_updated_display(self, obj: models.Readme) -> str:
        return timezone.localtime(obj.updated_at).strftime("%d.%m.%Y")


class ReadmeWriteSerializer(serializers.ModelSerializer[models.Readme]):
    person = serializers.PrimaryKeyRelatedField(
        queryset=models.Person.objects.all(), required=False, allow_null=True
    )

    class Meta:
        model = models.Readme
        fields = [
            "id",
            "person",
            "name",
            "status",
            "content",
            "content_de",
            "version",
            "letter_content",
            "letter_content_de",
            "letter_reference",
            "access_key",
            "order",
            "is_published",
        ]


class TechnologyWriteSerializer(serializers.ModelSerializer[models.Technology]):
    class Meta:
        model = models.Technology
        fields = [
            "id",
            "name",
            "slug",
            "category",
            "level",
            "order",
            "is_published",
            "show_in_radio",
        ]
        read_only_fields = ["slug"]


class SkillCategoryWriteSerializer(serializers.ModelSerializer[models.SkillCategory]):
    class Meta:
        model = models.SkillCategory
        fields = ["id", "name", "name_de", "slug", "order", "is_published"]


class SkillWriteSerializer(serializers.ModelSerializer[models.Skill]):
    class Meta:
        model = models.Skill
        fields = [
            "id",
            "name",
            "name_de",
            "category",
            "level",
            "technologies",
            "order",
            "is_published",
            "show_in_pdf",
        ]


class SocialLinkWriteSerializer(serializers.ModelSerializer[models.SocialLink]):
    person = serializers.PrimaryKeyRelatedField(
        queryset=models.Person.objects.all(), required=False, allow_null=True
    )

    class Meta:
        model = models.SocialLink
        fields = ["id", "person", "platform", "label", "url", "order", "is_published"]


class CertificateWriteSerializer(serializers.ModelSerializer[models.Certificate]):
    person = serializers.PrimaryKeyRelatedField(
        queryset=models.Person.objects.all(), required=False, allow_null=True
    )

    class Meta:
        model = models.Certificate
        fields = [
            "id",
            "person",
            "chapter",
            "name",
            "name_de",
            "issuer",
            "issue_date",
            "description",
            "description_de",
            "technologies",
            "media",
            "order",
            "is_published",
        ]

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        """Every certificate belongs to a chapter (E6); orphans may be edited without one."""
        if self.instance is not None and "chapter" not in attrs:
            return attrs  # partial edit of an orphan (e.g. unpublish, reorder) stays possible
        if attrs.get("chapter") is None:
            raise serializers.ValidationError(
                {"chapter": "A certificate needs a chapter: send the chapter id."}
            )
        return attrs


class ExpectedUpdatedAtMixin(serializers.Serializer[Any]):
    """Declares the optimistic-lock token in the schema; the viewset checks it, not the model."""

    expected_updated_at = serializers.CharField(
        write_only=True,
        required=False,
        help_text="``updated_at`` the client loaded (ISO 8601 with offset); 409 if stale.",
    )

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        """Drop the token: it is no model field."""
        attrs.pop("expected_updated_at", None)
        return attrs


class LanguageSerializer(ExpectedUpdatedAtMixin, serializers.ModelSerializer[models.Language]):
    """Read and write serializer of ``/api/languages/``."""

    class Meta:
        model = models.Language
        fields = ["id", "name", "name_de", "code", "cefr", "order", "updated_at"]
        read_only_fields = ["updated_at"]


class PrivacySectionSerializer(
    ExpectedUpdatedAtMixin, serializers.ModelSerializer[models.PrivacySection]
):
    """Admin read and write serializer of ``/api/admin/privacy-sections/``."""

    class Meta:
        model = models.PrivacySection
        fields = [
            "id",
            "key",
            "title",
            "title_de",
            "body",
            "body_de",
            "order",
            "is_visible",
            "updated_at",
        ]
        read_only_fields = ["updated_at"]


class PublicPrivacySectionSerializer(serializers.ModelSerializer[models.PrivacySection]):
    """Public payload of ``/api/privacy-sections/`` (visible sections only)."""

    class Meta:
        model = models.PrivacySection
        fields = ["key", "title", "title_de", "body", "body_de", "order"]
