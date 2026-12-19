"""factory_boy factories for CV models."""

from __future__ import annotations

import datetime as dt

import factory
from factory.django import DjangoModelFactory

from apps.cv import models


class PersonFactory(DjangoModelFactory):
    class Meta:
        model = models.Person

    slug = factory.Sequence(lambda n: f"person-{n}")
    first_name = "Nicolas"
    last_name = "Mischler"
    title = "Data Engineer"
    email = factory.LazyAttribute(lambda obj: f"{obj.slug}@example.com")
    location = "Bern, Switzerland"
    summary = "Engineer."


class TechnologyFactory(DjangoModelFactory):
    class Meta:
        model = models.Technology

    name = factory.Sequence(lambda n: f"Tech-{n}")
    slug = factory.Sequence(lambda n: f"tech-{n}")
    category = "Language"


class SkillCategoryFactory(DjangoModelFactory):
    class Meta:
        model = models.SkillCategory

    name = factory.Sequence(lambda n: f"Category {n}")
    slug = factory.Sequence(lambda n: f"category-{n}")


class SkillFactory(DjangoModelFactory):
    class Meta:
        model = models.Skill

    name = factory.Sequence(lambda n: f"Skill {n}")
    level = 4
    category = factory.SubFactory(SkillCategoryFactory)


class CertificateFactory(DjangoModelFactory):
    class Meta:
        model = models.Certificate

    person = factory.SubFactory(PersonFactory)
    name = factory.Sequence(lambda n: f"Cert {n}")
    issuer = "Authority"
    issue_date = dt.date(2024, 1, 1)
    # Public chapter of the same person (certificates inherit the visibility of the chapter).
    chapter = factory.SubFactory(
        "apps.cv.tests.factories.ChapterFactory", person=factory.SelfAttribute("..person")
    )


class SocialLinkFactory(DjangoModelFactory):
    class Meta:
        model = models.SocialLink

    person = factory.SubFactory(PersonFactory)
    platform = models.SocialLink.Platform.GITHUB
    url = "https://github.com/example"


class MediaAssetFactory(DjangoModelFactory):
    class Meta:
        model = models.MediaAsset

    file = factory.django.FileField(filename="example.png")
    alt_text = "Example"
    kind = models.MediaAsset.Kind.IMAGE


class AccessKeyFactory(DjangoModelFactory):
    class Meta:
        model = models.AccessKey

    person = factory.SubFactory(PersonFactory)
    label = "Test key"
    expires_at = dt.datetime(2026, 6, 30, 23, 59, tzinfo=dt.UTC)
    is_active = True


class ReadmeFactory(DjangoModelFactory):
    class Meta:
        model = models.Readme

    person = factory.SubFactory(PersonFactory)
    name = factory.Sequence(lambda n: f"Application {n}")
    content = "# Readme\n\nHello."
    version = "v1.0.0"


class ChapterFactory(DjangoModelFactory):
    class Meta:
        model = models.Chapter

    person = factory.SubFactory(PersonFactory)
    kind = models.Chapter.Kind.WORK
    title = "Data Engineer"
    organisation = "ACME"
    start = dt.date(2023, 1, 1)


class EducationChapterFactory(ChapterFactory):
    kind = models.Chapter.Kind.EDUCATION
    title = "BSc Engineering"
    organisation = "University"
    start_precision = models.Chapter.Precision.YEAR
    end_precision = models.Chapter.Precision.YEAR


class ProjectChapterFactory(ChapterFactory):
    kind = models.Chapter.Kind.PROJECT
    title = factory.Sequence(lambda n: f"Project {n}")
    slug = factory.Sequence(lambda n: f"project-{n}")
    organisation = ""


class HobbyChapterFactory(ChapterFactory):
    kind = models.Chapter.Kind.HOBBY
    title = factory.Sequence(lambda n: f"Hobby {n}")
    organisation = ""
    start = None


class SpeechTextFactory(DjangoModelFactory):
    """A station text by default; pass ``kind="chapter", chapter=..., key=""`` for chapters."""

    class Meta:
        model = models.SpeechText

    kind = models.SpeechText.Kind.STATION
    key = "role"
    lang = "de"
    text = factory.Sequence(lambda n: f"Sprechtext Nummer {n}.")


class AudioClipFactory(DjangoModelFactory):
    """A clip whose hash is set by the caller (see ``apps.cv.audio.state.current_hash``)."""

    class Meta:
        model = models.AudioClip

    text_hash = factory.Sequence(lambda n: f"{n:064x}")
    text = "Text"
    lang = "de"
    voice_id = "voice1"
    model = "eleven_multilingual_v2"
    settings = factory.LazyFunction(dict)
    file = factory.django.FileField(filename="clip.mp3", data=b"ID3-audio-bytes")
    characters = 4
