from django.contrib import admin

from . import models


@admin.register(models.Person)
class PersonAdmin(admin.ModelAdmin):  # type: ignore[type-arg]
    list_display = ("full_name", "title", "email", "is_published")
    search_fields = ("first_name", "last_name", "email")


@admin.register(models.Technology)
class TechnologyAdmin(admin.ModelAdmin):  # type: ignore[type-arg]
    list_display = ("name", "category", "order", "show_in_radio", "is_published")
    list_filter = ("show_in_radio",)
    search_fields = ("name", "category")
    prepopulated_fields = {"slug": ("name",)}


@admin.register(models.SkillCategory)
class SkillCategoryAdmin(admin.ModelAdmin):  # type: ignore[type-arg]
    list_display = ("name", "order")
    prepopulated_fields = {"slug": ("name",)}


@admin.register(models.Skill)
class SkillAdmin(admin.ModelAdmin):  # type: ignore[type-arg]
    list_display = ("name", "category", "level", "order", "show_in_pdf")
    list_filter = ("category",)
    filter_horizontal = ("technologies",)


@admin.register(models.Certificate)
class CertificateAdmin(admin.ModelAdmin):  # type: ignore[type-arg]
    list_display = ("name", "issuer", "issue_date", "is_published")
    list_filter = ("chapter",)
    date_hierarchy = "issue_date"
    autocomplete_fields = ("person", "chapter")


@admin.register(models.SocialLink)
class SocialLinkAdmin(admin.ModelAdmin):  # type: ignore[type-arg]
    list_display = ("platform", "url", "order")
    list_filter = ("platform",)


@admin.register(models.MediaAsset)
class MediaAssetAdmin(admin.ModelAdmin):  # type: ignore[type-arg]
    list_display = ("file", "kind", "fit", "alt_text", "license", "order")
    list_filter = ("kind", "fit", "license")


class ChapterMediaInline(admin.TabularInline):  # type: ignore[type-arg]
    model = models.ChapterMedia
    extra = 0


@admin.register(models.Chapter)
class ChapterAdmin(admin.ModelAdmin):  # type: ignore[type-arg]
    list_display = ("title", "kind", "subtype", "organisation", "start", "end", "visibility")
    list_filter = ("kind", "visibility", "is_published")
    search_fields = ("title", "title_de", "organisation")
    filter_horizontal = ("technologies",)
    inlines = (ChapterMediaInline,)
    # A milestone is a date: Chapter.clean() rejects an end for it, save() clears it.


@admin.register(models.ChapterMedia)
class ChapterMediaAdmin(admin.ModelAdmin):  # type: ignore[type-arg]
    list_display = ("chapter", "media", "role", "requires_key", "order")
    list_filter = ("role", "requires_key")


@admin.register(models.Language)
class LanguageAdmin(admin.ModelAdmin):  # type: ignore[type-arg]
    list_display = ("name", "code", "cefr", "order")


@admin.register(models.PrivacySection)
class PrivacySectionAdmin(admin.ModelAdmin):  # type: ignore[type-arg]
    list_display = ("key", "title", "order", "is_visible")


@admin.register(models.SpeechText)
class SpeechTextAdmin(admin.ModelAdmin):  # type: ignore[type-arg]
    list_display = ("kind", "chapter", "key", "lang", "status", "updated_at")
    list_filter = ("kind", "lang", "status")
    search_fields = ("text",)
    raw_id_fields = ("chapter",)


@admin.register(models.AudioClip)
class AudioClipAdmin(admin.ModelAdmin):  # type: ignore[type-arg]
    list_display = ("text_hash", "lang", "voice_id", "model", "characters", "created_at")
    list_filter = ("lang",)
    search_fields = ("text_hash", "text")
    raw_id_fields = ("speech_text",)
