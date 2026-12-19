"""CV API router."""

from django.urls import path
from rest_framework.routers import DefaultRouter

from . import admin_chapter_media, admin_chapters, media_credits, views
from .audio import views as audio_views

router = DefaultRouter()
router.register("cv", views.PersonViewSet, basename="cv")
router.register("certificates", views.CertificateViewSet, basename="certificate")
router.register("technologies", views.TechnologyViewSet, basename="technology")
router.register("skill-categories", views.SkillCategoryViewSet, basename="skill-category")
router.register("skills", views.SkillViewSet, basename="skill")
router.register("social-links", views.SocialLinkViewSet, basename="social-link")
router.register("media-assets", views.MediaAssetViewSet, basename="media-asset")
router.register("access-keys", views.AccessKeyViewSet, basename="access-key")
router.register("admin/chapters", admin_chapters.AdminChapterViewSet, basename="admin-chapter")
router.register("admin/readmes", views.ReadmeViewSet, basename="readme")
router.register("admin/speech-texts", audio_views.SpeechTextViewSet, basename="admin-speech-text")
router.register("languages", views.LanguageViewSet, basename="language")
router.register(
    "admin/privacy-sections", views.AdminPrivacySectionViewSet, basename="admin-privacy-section"
)

urlpatterns = [
    path(
        "admin/chapters/<int:chapter_id>/media/",
        admin_chapter_media.AdminChapterMediaListView.as_view(),
        name="admin-chapter-media",
    ),
    path(
        "admin/chapters/<int:chapter_id>/media/<int:pk>/",
        admin_chapter_media.AdminChapterMediaDetailView.as_view(),
        name="admin-chapter-media-detail",
    ),
    path("admin/cv/", views.AdminCvView.as_view(), name="admin-cv"),
    path(
        "privacy-sections/",
        views.PublicPrivacySectionListView.as_view(),
        name="privacy-sections",
    ),
    path(
        "admin/audio/settings/",
        audio_views.AudioSettingsView.as_view(),
        name="admin-audio-settings",
    ),
    path(
        "admin/audio/summary/", audio_views.AudioSummaryView.as_view(), name="admin-audio-summary"
    ),
    path("admin/audio/plan/", audio_views.AudioPlanView.as_view(), name="admin-audio-plan"),
    path(
        "admin/audio/generate/",
        audio_views.AudioGenerateView.as_view(),
        name="admin-audio-generate",
    ),
    path("admin/audio/clips/", audio_views.AudioClipListView.as_view(), name="admin-audio-clips"),
    path(
        "admin/audio/cleanup/", audio_views.AudioCleanupView.as_view(), name="admin-audio-cleanup"
    ),
    path("media-credits/", media_credits.MediaCreditsView.as_view(), name="media-credits"),
    *router.urls,
]
