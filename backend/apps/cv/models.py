"""CV domain models.

Conventions enforced via the :class:`Orderable` abstract base:
- ``order`` for manual sort, ``is_published`` for visibility,
  and ``created_at``/``updated_at`` timestamps.
- All foreign keys use ``PROTECT`` to prevent accidental cascading deletes.
- Translatable text fields are duplicated as ``<field>`` (English, canonical)
  and ``<field>_de`` (German) for the MVP locale strategy described in the
  implementation plan. The API exposes both, and the frontend picks one.
"""

from __future__ import annotations

import posixpath
import secrets
import uuid
from typing import Any

from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator, RegexValidator
from django.db import models
from django.utils import timezone

from . import media_derive
from .audio.constants import AUDIO_LANGS, DEFAULT_AUDIO_MODEL, SPEECH_TEXT_MAX_CHARS
from .audio.rules import target_errors
from .chapters import end_for_precision, start_for_precision, unique_slug
from .licenses import LICENSE_CHOICES, OWN, credit_errors


def _generate_access_token() -> str:
    return secrets.token_urlsafe(24)


def upload_to_random(instance: models.Model, filename: str) -> str:
    """Return a randomised storage path for an uploaded media file.

    The original name is not part of the path (it stays out of guessable URLs);
    only the extension is kept. Existing files are not renamed.

    Args:
        instance: Model instance the file belongs to (unused).
        filename: Original upload name; only its lower-cased extension is used.

    Returns:
        ``uploads/<YYYY>/<MM>/<uuid4 hex><ext>`` relative to ``MEDIA_ROOT``.
    """
    extension = posixpath.splitext(filename)[1].lower()[:16]
    stamp = timezone.now()
    return f"uploads/{stamp:%Y}/{stamp:%m}/{uuid.uuid4().hex}{extension}"


# The PDF header line is one line wide; longer text would wrap into the summary.
TAGLINE_MAX_CHARS = 70
# The first radio station shows the summary in a few lines (#159).
RADIO_SUMMARY_MAX_CHARS = 400
# Imprint text on the privacy page, plain text with line breaks (#161).
IMPRINT_MAX_CHARS = 1000
# One section of the privacy page (#176).
PRIVACY_BODY_MAX_CHARS = 4000
# Palette of the radio when none is chosen (name from ``apps/exports/palettes.toml``).
DEFAULT_RADIO_PALETTE = "Salbei"


def default_audio_langs() -> list[str]:
    """Default of ``Person.radio_audio_langs``: both languages."""
    return list(AUDIO_LANGS)


def validate_audio_langs(value: Any) -> None:
    """Validate ``Person.radio_audio_langs``.

    Args:
        value: Stored JSON value.

    Raises:
        ValidationError: Not a list, unknown or duplicate language, or not in the
            order ``de`` before ``en``.
    """
    if not isinstance(value, list) or not all(isinstance(item, str) for item in value):
        raise ValidationError("Expected a list of language codes.")
    if any(item not in AUDIO_LANGS for item in value):
        raise ValidationError(f"Allowed languages: {list(AUDIO_LANGS)}.")
    if len(set(value)) != len(value):
        raise ValidationError("Duplicate language.")
    if value != [lang for lang in AUDIO_LANGS if lang in value]:
        raise ValidationError("Languages must be ordered de before en.")


def audio_upload_to(instance: AudioClip, filename: str) -> str:
    """Return the storage path of a generated clip.

    Args:
        instance: Clip whose ``text_hash`` names the file.
        filename: Ignored (the hash is the name).

    Returns:
        ``audio/<text_hash>.mp3`` relative to ``MEDIA_ROOT``.
    """
    return f"audio/{instance.text_hash}.mp3"


class Orderable(models.Model):
    order = models.PositiveIntegerField(default=0, db_index=True)
    is_published = models.BooleanField(default=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True
        ordering = ["order", "id"]


class MediaAsset(Orderable):
    class Kind(models.TextChoices):
        IMAGE = "image", "Image"
        DOCUMENT = "document", "Document"
        VIDEO = "video", "Video"

    class Fit(models.TextChoices):
        AUTO = "auto", "Auto"
        COVER = "cover", "Cover (fill)"
        CONTAIN = "contain", "Contain (fit)"

    file = models.FileField(upload_to=upload_to_random)
    alt_text = models.CharField(max_length=255, blank=True)
    kind = models.CharField(max_length=16, choices=Kind.choices, default=Kind.IMAGE)
    fit = models.CharField(
        max_length=8,
        choices=Fit.choices,
        default=Fit.AUTO,
        help_text="auto: contain for transparent or very wide/tall images, else cover.",
    )
    focal_x = models.FloatField(
        default=0.5, validators=[MinValueValidator(0.0), MaxValueValidator(1.0)]
    )
    focal_y = models.FloatField(
        default=0.5, validators=[MinValueValidator(0.0), MaxValueValidator(1.0)]
    )
    # Derived files (see media_derive); same access level and signing as ``file``.
    preview = models.CharField(max_length=255, blank=True, editable=False)
    variants = models.JSONField(default=list, blank=True, editable=False)
    # Tiny blurred WebP as data URI; the only public trace of a key-only photo (#147).
    blur = models.TextField(blank=True, editable=False)
    width = models.PositiveIntegerField(null=True, blank=True, editable=False)
    height = models.PositiveIntegerField(null=True, blank=True, editable=False)
    auto_fit = models.CharField(
        max_length=8, choices=Fit.choices[1:], default=Fit.COVER, editable=False
    )
    derived_for = models.CharField(max_length=255, blank=True, editable=False)
    # Credit of a third-party image (#153); "own" needs none (see media_credits).
    license = models.CharField(max_length=16, choices=LICENSE_CHOICES, default=OWN)
    credit_author = models.CharField(max_length=200, blank=True)
    credit_source_url = models.URLField(max_length=500, blank=True)
    license_name = models.CharField(max_length=100, blank=True)
    license_url = models.URLField(max_length=500, blank=True)
    credit_modified = models.BooleanField(
        default=False, help_text="The image was edited (needed for share-alike licences)."
    )

    def __str__(self) -> str:
        return f"{self.kind}: {self.file.name}"

    def save(self, *args: Any, **kwargs: Any) -> None:
        """Save; (re)generate derived files when the file is new or was replaced."""
        super().save(*args, **kwargs)
        if kwargs.get("update_fields") is None and self.file and self.derived_for != self.file.name:
            self.refresh_derived()

    def refresh_derived(self) -> None:
        """Regenerate previews and variants and store them (also marks the file as done)."""
        media_derive.generate(self)
        self.derived_for = str(self.file.name)
        fields = ("preview", "variants", "blur", "width", "height", "auto_fit", "derived_for")
        type(self).objects.filter(pk=self.pk).update(**{f: getattr(self, f) for f in fields})

    def delete(self, *args: Any, **kwargs: Any) -> tuple[int, dict[str, int]]:
        """Delete the row and its derived files."""
        media_derive.remove_derived(self)
        return super().delete(*args, **kwargs)

    def clean(self) -> None:
        """Require author and source for third-party images (Django admin forms call this)."""
        errors = credit_errors(
            self.license,
            self.credit_author,
            self.credit_source_url,
            self.license_name,
            self.license_url,
        )
        if errors:
            raise ValidationError(errors)

    @property
    def effective_fit(self) -> str:
        """``cover`` or ``contain``: the chosen fit, or the automatic one for ``auto``."""
        return self.auto_fit if self.fit == self.Fit.AUTO else self.fit


class Technology(Orderable):
    name = models.CharField(max_length=80, unique=True, db_index=True)
    slug = models.SlugField(max_length=80, unique=True, db_index=True)
    category = models.CharField(max_length=64, blank=True)
    show_in_radio = models.BooleanField(
        default=False,
        help_text="List this technology in the Stack station of the radio player.",
    )
    level = models.PositiveSmallIntegerField(
        default=3,
        validators=[MinValueValidator(1), MaxValueValidator(5)],
        help_text="1-5 proficiency.",
    )

    class Meta(Orderable.Meta):
        verbose_name_plural = "technologies"

    def __str__(self) -> str:
        return self.name

    def save(self, *args: Any, **kwargs: Any) -> None:
        """Save; an empty slug is generated from the name (unique, not client-writable)."""
        if not self.slug:
            taken = Technology.objects.exclude(pk=self.pk).values_list("slug", flat=True)
            self.slug = unique_slug(self.name, set(taken), fallback="technology", max_length=80)
        super().save(*args, **kwargs)


class Language(models.Model):
    """A spoken language with its CEFR level, shown in the Languages station and the PDF."""

    class Cefr(models.TextChoices):
        A1 = "A1", "A1"
        A2 = "A2", "A2"
        B1 = "B1", "B1"
        B2 = "B2", "B2"
        C1 = "C1", "C1"
        C2 = "C2", "C2"

    name = models.CharField(max_length=80, help_text="English name.")
    name_de = models.CharField(max_length=80, blank=True)
    code = models.CharField(
        max_length=3,
        validators=[RegexValidator(r"^[A-Za-z]{2,3}$", "Two or three letters.")],
        help_text="Short code shown in the radio, e.g. DE.",
    )
    cefr = models.CharField(max_length=2, choices=Cefr.choices, default=Cefr.B1)
    order = models.PositiveIntegerField(default=0, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["order", "id"]

    def __str__(self) -> str:
        return f"{self.name} ({self.cefr})"

    def save(self, *args: Any, **kwargs: Any) -> None:
        """Save with an upper-case code."""
        self.code = self.code.upper()
        super().save(*args, **kwargs)


class PrivacySection(models.Model):
    """One section of the privacy page (#176); the imprint and image credits stay dynamic."""

    key = models.SlugField(max_length=40, unique=True)
    title = models.CharField(max_length=120, help_text="English title.")
    title_de = models.CharField(max_length=120, blank=True)
    body = models.TextField(blank=True, max_length=PRIVACY_BODY_MAX_CHARS)
    body_de = models.TextField(blank=True, max_length=PRIVACY_BODY_MAX_CHARS)
    order = models.PositiveIntegerField(default=0, db_index=True)
    is_visible = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["order", "id"]

    def __str__(self) -> str:
        return self.key


class Person(Orderable):
    class FunnyTheme(models.TextChoices):
        NONE = "none", "None"
        DOG = "dog", "Dog"
        VIRUS = "virus", "Virus"
        POWER = "power", "Power"

    slug = models.SlugField(max_length=80, unique=True, db_index=True)
    first_name = models.CharField(max_length=80)
    last_name = models.CharField(max_length=80)
    title = models.CharField(max_length=160)
    title_de = models.CharField(max_length=160, blank=True)
    email = models.EmailField()
    public_email = models.EmailField(
        blank=True,
        help_text="Contact address shown to everyone (not masked); empty hides it.",
    )
    phone = models.CharField(max_length=40, blank=True)
    location = models.CharField(max_length=160, blank=True)
    address = models.CharField(max_length=200, blank=True)
    zivilstand = models.CharField(max_length=40, blank=True)
    zivilstand_de = models.CharField(max_length=40, blank=True)
    date_of_birth = models.DateField(null=True, blank=True)
    summary = models.TextField(blank=True)
    summary_de = models.TextField(blank=True)
    tagline = models.CharField(
        max_length=TAGLINE_MAX_CHARS,
        blank=True,
        help_text='Header line of the PDF, parts separated by " · ". Empty uses the default.',
    )
    tagline_de = models.CharField(max_length=TAGLINE_MAX_CHARS, blank=True)
    # Text of the first CV-show station (#159); empty keeps the static radio text.
    radio_summary = models.TextField(blank=True, max_length=RADIO_SUMMARY_MAX_CHARS)
    radio_summary_de = models.TextField(blank=True, max_length=RADIO_SUMMARY_MAX_CHARS)
    # Imprint text of the privacy page (#161); name, location, e-mail come from the person.
    imprint = models.TextField(blank=True, max_length=IMPRINT_MAX_CHARS)
    imprint_de = models.TextField(blank=True, max_length=IMPRINT_MAX_CHARS)
    photo = models.ForeignKey(
        MediaAsset, null=True, blank=True, on_delete=models.PROTECT, related_name="people"
    )
    photo_funny = models.ForeignKey(
        MediaAsset,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="people_funny",
        help_text="Profile picture for the active funny theme; falls back to the theme default.",
    )
    active_funny_theme = models.CharField(
        max_length=20,
        choices=FunnyTheme.choices,
        default=FunnyTheme.DOG,
        help_text="Which funny theme (besides Normal) is selectable on the public site.",
    )
    pdf_design = models.CharField(
        max_length=1,
        choices=[("a", "A Radio display"), ("b", "B Template")],
        default="a",
        help_text="Default PDF design; an explicit export parameter wins.",
    )
    pdf_variant = models.CharField(
        max_length=10,
        choices=[("onepager", "One-pager"), ("full", "Full version")],
        default="onepager",
        help_text="Default PDF variant; the full version only exists as design a.",
    )
    radio_palette = models.CharField(
        max_length=40,
        default=DEFAULT_RADIO_PALETTE,
        help_text="Colour palette of the radio and web (name from palettes.toml).",
    )
    pdf_palette = models.CharField(
        max_length=40,
        blank=True,
        help_text="Default PDF palette (name from palettes.toml); empty = same as radio_palette.",
    )
    # Radio audio track (U5), two independent switches; off = that part stays silent and
    # its clips 404 for visitors. Noise and transition sound do not depend on them.
    radio_audio_show_enabled = models.BooleanField(
        default=False, help_text="Speech of the six stations (Start show)."
    )
    radio_audio_timetravel_enabled = models.BooleanField(
        default=False,
        help_text="Speech of the time travel episodes incl. intro and outro (podcast).",
    )
    radio_voice_id = models.CharField(
        max_length=64,
        blank=True,
        validators=[RegexValidator(r"^[A-Za-z0-9]*$", "Letters and digits only.")],
        help_text="ElevenLabs voice id.",
    )
    radio_audio_model = models.CharField(
        max_length=64,
        default=DEFAULT_AUDIO_MODEL,
        validators=[RegexValidator(r"^[a-z0-9_]+$", "Lower-case letters, digits, underscore.")],
        help_text="ElevenLabs model id.",
    )
    radio_audio_langs = models.JSONField(
        default=default_audio_langs,
        validators=[validate_audio_langs],
        help_text='Spoken languages, subset of ["de", "en"].',
    )
    # Lock of the clip generation (admin page and CLI): set while a run is going on.
    radio_audio_generating_since = models.DateTimeField(null=True, blank=True, editable=False)

    def __str__(self) -> str:
        return f"{self.first_name} {self.last_name}"

    def clean(self) -> None:
        """Validate the PDF defaults (design, variant, palette and their combination)."""
        from apps.exports import cv_design  # lazy: cv_design imports this module

        errors = cv_design.check_choice(self.pdf_design, self.pdf_variant, self.pdf_palette)
        problems: dict[str, str] = {f"pdf_{k}": v for k, v in errors.items()}
        if self.radio_palette not in cv_design.palettes():
            problems["radio_palette"] = f"Must be one of {sorted(cv_design.palettes())}."
        if problems:
            raise ValidationError(problems)

    @property
    def full_name(self) -> str:
        return f"{self.first_name} {self.last_name}"


class AccessKey(models.Model):
    """Time-limited access token that unblurs the public CV's sensitive fields.

    Admins generate a key with an ``expires_at`` date and share the URL
    ``https://<host>/?key=<token>`` with the requester. The frontend stores
    the token in localStorage and forwards it on each ``GET /api/cv/`` call.
    """

    person = models.ForeignKey(Person, on_delete=models.CASCADE, related_name="access_keys")
    token = models.CharField(
        max_length=64, unique=True, db_index=True, default=_generate_access_token
    )
    label = models.CharField(max_length=120, blank=True)
    expires_at = models.DateTimeField()
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"AccessKey<{self.label or self.token[:8]} expires={self.expires_at.isoformat()}>"

    @property
    def is_valid(self) -> bool:
        return self.is_active and self.expires_at > timezone.now()


class Readme(Orderable):
    """A per-application "README" cover document, authored in Markdown.

    Each job application gets its own named document. The body supports
    Mermaid diagrams (rendered client-side to SVG for the PDF export) and a
    small set of ``{{placeholder}}`` tokens resolved at render time:
    ``{{access_url}}``, ``{{expires_at}}``, ``{{version}}`` and ``{{updated}}``.
    Bodies are bilingual (``content`` = English, ``content_de`` = German),
    mirroring the dual-field strategy used across the CV models.
    """

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        SENT = "sent", "Sent"
        INTERVIEW = "interview", "Interview"
        CLOSED = "closed", "Closed"

    person = models.ForeignKey(Person, on_delete=models.PROTECT, related_name="readmes")
    name = models.CharField(max_length=160, help_text="Application/company label.")
    status = models.CharField(
        max_length=16,
        choices=Status.choices,
        default=Status.DRAFT,
        db_index=True,
        help_text="Progress of the application (draft, sent, interview, closed).",
    )
    content = models.TextField(blank=True)
    content_de = models.TextField(blank=True)
    version = models.CharField(max_length=40, default="v1.0.0")
    # Motivation letter — a second per-application document (same {{badges}} token,
    # whose first chip is the editable application reference below).
    letter_content = models.TextField(blank=True)
    letter_content_de = models.TextField(blank=True)
    letter_reference = models.CharField(max_length=120, blank=True)
    access_key = models.ForeignKey(
        AccessKey,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="readmes",
        help_text="Source for the auto-filled access URL and expiry date.",
    )

    def __str__(self) -> str:
        return self.name


class SkillCategory(Orderable):
    name = models.CharField(max_length=80, unique=True)
    name_de = models.CharField(max_length=80, blank=True)
    slug = models.SlugField(max_length=80, unique=True, db_index=True)

    class Meta(Orderable.Meta):
        verbose_name_plural = "skill categories"

    def __str__(self) -> str:
        return self.name


class Skill(Orderable):
    name = models.CharField(max_length=80)
    name_de = models.CharField(max_length=80, blank=True)
    category = models.ForeignKey(SkillCategory, on_delete=models.PROTECT, related_name="skills")
    level = models.PositiveSmallIntegerField(default=3, help_text="1-5 proficiency")
    technologies = models.ManyToManyField(Technology, blank=True, related_name="skills")
    show_in_pdf = models.BooleanField(
        default=True, help_text="Include this skill in the exported CV PDF."
    )

    class Meta(Orderable.Meta):
        constraints = [
            models.UniqueConstraint(fields=["category", "name"], name="unique_skill_per_category"),
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.category.name})"


class Certificate(Orderable):
    person = models.ForeignKey(Person, on_delete=models.PROTECT, related_name="certificates")
    name = models.CharField(max_length=200)
    name_de = models.CharField(max_length=200, blank=True)
    issuer = models.CharField(max_length=160)
    issue_date = models.DateField()
    description = models.TextField(blank=True)
    description_de = models.TextField(blank=True)
    chapter = models.ForeignKey(
        "Chapter",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="certificates",
        help_text="Chapter this certificate belongs to.",
    )
    technologies = models.ManyToManyField(Technology, blank=True, related_name="certificates")
    media = models.ForeignKey(
        MediaAsset, null=True, blank=True, on_delete=models.PROTECT, related_name="certificates"
    )

    class Meta(Orderable.Meta):
        ordering = ["-issue_date", "order"]

    def __str__(self) -> str:
        return f"{self.name} ({self.issuer})"


class SocialLink(Orderable):
    class Platform(models.TextChoices):
        GITHUB = "github", "GitHub"
        LINKEDIN = "linkedin", "LinkedIn"
        XING = "xing", "Xing"
        EMAIL = "email", "Email"
        WEBSITE = "website", "Website"
        OTHER = "other", "Other"

    person = models.ForeignKey(Person, on_delete=models.PROTECT, related_name="social_links")
    platform = models.CharField(max_length=20, choices=Platform.choices)
    label = models.CharField(max_length=80, blank=True)
    url = models.URLField()

    def __str__(self) -> str:
        return f"{self.platform}: {self.url}"


class Chapter(Orderable):
    """Common source for web, PDF and audio: work, education, hobby, milestone, project.

    The old tables ``Experience``, ``Education``, ``TimelineEntry`` and
    ``Project`` are gone (migration 0030, see ``docs/erd.md``). ``start`` is only
    nullable for hobbies. ``end`` is stored as the last day of the period named
    by ``end_precision`` (year: 31 December, month: last day of the month).
    A milestone is a date, not a range: ``save()`` forces ``end = None``.
    """

    class Kind(models.TextChoices):
        WORK = "work", "Work"
        EDUCATION = "education", "Education"
        HOBBY = "hobby", "Hobby"
        MILESTONE = "milestone", "Milestone"
        PROJECT = "project", "Project"

    class Precision(models.TextChoices):
        YEAR = "year", "Year"
        MONTH = "month", "Month"
        DAY = "day", "Day"

    class Visibility(models.TextChoices):
        PUBLIC = "public", "Public"
        KEY = "key", "Only with access key"
        PRIVATE = "private", "Private (admin only)"

    person = models.ForeignKey(Person, on_delete=models.PROTECT, related_name="chapters")
    kind = models.CharField(max_length=16, choices=Kind.choices, db_index=True)
    subtype = models.CharField(
        max_length=20,
        blank=True,
        help_text="milestone: award, transition, other; project: code, woodwork.",
    )
    slug = models.SlugField(
        max_length=160,
        blank=True,
        help_text="Unique per person; generated from the title if empty (not client-writable).",
    )
    title = models.CharField(max_length=160)
    title_de = models.CharField(max_length=160, blank=True)
    short_title = models.CharField(max_length=80, blank=True)
    short_title_de = models.CharField(max_length=80, blank=True)
    organisation = models.CharField(max_length=160, blank=True)
    location = models.CharField(max_length=160, blank=True)
    start = models.DateField(null=True, blank=True, help_text="Empty only for hobbies.")
    start_precision = models.CharField(
        max_length=8, choices=Precision.choices, default=Precision.MONTH
    )
    end = models.DateField(null=True, blank=True, help_text="Empty = ongoing.")
    end_precision = models.CharField(
        max_length=8, choices=Precision.choices, default=Precision.MONTH
    )
    summary = models.TextField(blank=True)
    summary_de = models.TextField(blank=True)
    details = models.TextField(blank=True)
    details_de = models.TextField(blank=True)
    visibility = models.CharField(
        max_length=8, choices=Visibility.choices, default=Visibility.PUBLIC, db_index=True
    )
    technologies = models.ManyToManyField(Technology, blank=True, related_name="chapters")
    url = models.URLField(blank=True)
    repo_url = models.URLField(blank=True)
    show_in_pdf = models.BooleanField(default=False)

    class Meta(Orderable.Meta):
        ordering = ["order", "-start"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(start__isnull=False) | models.Q(kind="hobby"),
                name="chapter_start_required_unless_hobby",
            ),
            models.UniqueConstraint(
                fields=["person", "slug"],
                condition=~models.Q(slug=""),
                name="chapter_slug_unique_per_person",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.kind}: {self.title}"

    def save(self, *args: Any, **kwargs: Any) -> None:
        self.start = start_for_precision(self.start, self.start_precision)
        if self.kind == self.Kind.MILESTONE:
            # A milestone is a date, not a range: no end, default end precision.
            self.end = None
            self.end_precision = self.Precision.MONTH
        else:
            self.end = end_for_precision(self.end, self.end_precision)
        if not self.slug:
            taken = Chapter.objects.filter(person_id=self.person_id).exclude(pk=self.pk)
            self.slug = unique_slug(
                self.title, set(taken.values_list("slug", flat=True)), fallback=str(self.kind)
            )
        super().save(*args, **kwargs)

    def clean(self) -> None:
        """Validate that a milestone has no end (Django admin forms call this)."""
        if self.kind == self.Kind.MILESTONE and self.end is not None:
            raise ValidationError({"end": "A milestone is a date and has no end."})


class ChapterMedia(Orderable):
    """A media file shown with a chapter, in the role cover, attachment or gallery."""

    class Role(models.TextChoices):
        COVER = "cover", "Cover"
        ATTACHMENT = "attachment", "Attachment"
        GALLERY = "gallery", "Gallery"

    chapter = models.ForeignKey(Chapter, on_delete=models.PROTECT, related_name="chapter_media")
    media = models.ForeignKey(MediaAsset, on_delete=models.PROTECT, related_name="chapter_media")
    role = models.CharField(max_length=16, choices=Role.choices, default=Role.ATTACHMENT)
    # True: this file needs an access key even as cover or gallery of a public chapter (#147).
    requires_key = models.BooleanField(default=False)

    class Meta(Orderable.Meta):
        verbose_name_plural = "chapter media"

    def __str__(self) -> str:
        return f"{self.chapter_id}: {self.role}"


class SpeechText(models.Model):
    """Text the radio speaks: one per chapter, station, intro or outro and language (U5).

    ``status`` is stored (draft, approved); the visible ``state`` (draft,
    approved, generated, stale) is derived in :mod:`apps.cv.audio.state`.
    """

    class Kind(models.TextChoices):
        CHAPTER = "chapter", "Chapter"
        STATION = "station", "Station"
        INTRO = "intro", "Intro"
        OUTRO = "outro", "Outro"

    class Lang(models.TextChoices):
        DE = "de", "German"
        EN = "en", "English"

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        APPROVED = "approved", "Approved"

    kind = models.CharField(max_length=16, choices=Kind.choices, db_index=True)
    chapter = models.ForeignKey(
        Chapter, null=True, blank=True, on_delete=models.CASCADE, related_name="speech_texts"
    )
    key = models.CharField(max_length=16, blank=True)
    lang = models.CharField(max_length=2, choices=Lang.choices)
    text = models.TextField(blank=True, max_length=SPEECH_TEXT_MAX_CHARS)
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.DRAFT, db_index=True
    )
    approved_at = models.DateTimeField(null=True, blank=True)
    approved_source_hash = models.CharField(max_length=64, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["kind", "chapter_id", "key", "lang"]
        constraints = [
            models.UniqueConstraint(
                fields=["chapter", "lang"],
                condition=models.Q(chapter__isnull=False),
                name="speechtext_unique_chapter",
            ),
            models.UniqueConstraint(
                fields=["kind", "key", "lang"],
                condition=models.Q(chapter__isnull=True),
                name="speechtext_unique_global",
            ),
        ]

    def __str__(self) -> str:
        target = f"chapter {self.chapter_id}" if self.chapter_id else f"{self.kind} {self.key}"
        return f"{target} {self.lang}"

    def clean(self) -> None:
        """Check kind, chapter and key together (Django admin forms call this)."""
        errors = target_errors(self.kind, self.chapter_id is not None, self.key, self.lang)
        if errors:
            raise ValidationError(errors)

    @property
    def label(self) -> str:
        """Language-neutral label: chapter:<id>, station:<key>, intro:<key> or outro."""
        if self.kind == self.Kind.CHAPTER:
            return f"chapter:{self.chapter_id}"
        if self.kind == self.Kind.OUTRO:
            return "outro"
        return f"{self.kind}:{self.key}"


class AudioClip(models.Model):
    """A generated MP3 with its provenance, cached by ``text_hash`` (U5)."""

    speech_text = models.ForeignKey(
        SpeechText, null=True, blank=True, on_delete=models.SET_NULL, related_name="clips"
    )
    text_hash = models.CharField(max_length=64, unique=True)
    text = models.TextField(help_text="Exactly the text that was sent.")
    lang = models.CharField(max_length=2)
    voice_id = models.CharField(max_length=64)
    model = models.CharField(max_length=64)
    settings = models.JSONField(help_text="Voice settings that were sent.")
    file = models.FileField(upload_to=audio_upload_to)
    characters = models.PositiveIntegerField()
    duration_ms = models.PositiveIntegerField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"clip {self.text_hash[:12]} {self.lang}"

    def delete(self, *args: Any, **kwargs: Any) -> tuple[int, dict[str, int]]:
        """Delete the row and its file."""
        if self.file:
            self.file.delete(save=False)
        return super().delete(*args, **kwargs)
