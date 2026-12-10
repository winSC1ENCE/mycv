"""Tests for image credits of third-party images (story #153)."""

from __future__ import annotations

import datetime as dt
from typing import Any

import pytest
from django.core.exceptions import ValidationError
from rest_framework.test import APIClient

from apps.cv import models
from apps.cv.licenses import credit_errors
from apps.cv.media_credits import credit_of

from .factories import MediaAssetFactory, PersonFactory

pytestmark = pytest.mark.django_db

CC = {
    "license": "cc-by-sa-3.0",
    "credit_author": "Roland zh",
    "credit_source_url": "https://commons.wikimedia.org/wiki/File:X.jpg",
}


def _chapter(person: models.Person, **kw: Any) -> models.Chapter:
    defaults: dict[str, Any] = {
        "kind": "milestone",
        "title": "Born",
        "title_de": "Geboren",
        "start": dt.date(1976, 1, 1),
        "visibility": "public",
    }
    defaults.update(kw)
    return models.Chapter.objects.create(person=person, **defaults)


def test_credit_errors() -> None:
    assert credit_errors("own", "", "", "", "") == {}
    assert set(credit_errors("cc0", " ", "", "", "")) == {"credit_author", "credit_source_url"}
    assert credit_errors("cc-by-4.0", "A", "https://x.example/", "", "") == {}
    assert set(credit_errors("other", "A", "https://x.example/", "", "")) == {
        "license_name",
        "license_url",
    }
    assert set(credit_errors("other", "A", "https://x.example/", "X", "")) == {"license_url"}
    assert set(credit_errors("other", "A", "https://x.example/", "", "https://l/")) == {
        "license_name"
    }


def test_credit_of_known_and_other_licence() -> None:
    assert credit_of(MediaAssetFactory()) is None
    cc = credit_of(MediaAssetFactory(**CC, credit_modified=True))
    assert cc == {
        "author": "Roland zh",
        "source_url": "https://commons.wikimedia.org/wiki/File:X.jpg",
        "license": "cc-by-sa-3.0",
        "license_label": "CC BY-SA 3.0",
        "license_url": "https://creativecommons.org/licenses/by-sa/3.0/",
        "modified": True,
    }
    pd = credit_of(
        MediaAssetFactory(license="pd", credit_author="A", credit_source_url="https://a/")
    )
    assert pd is not None and (pd["license_label"], pd["license_url"]) == ("Public domain", "")
    other = credit_of(
        MediaAssetFactory(
            license="other",
            credit_author="A",
            credit_source_url="https://a.example/",
            license_name="Free licence X",
            license_url="https://a.example/licence",
        )
    )
    assert other is not None
    assert (other["license_label"], other["license_url"]) == (
        "Free licence X",
        "https://a.example/licence",
    )


def test_model_clean_requires_author_and_source() -> None:
    asset = MediaAssetFactory.build(license="cc-by-4.0")
    with pytest.raises(ValidationError) as exc:
        asset.clean()
    assert set(exc.value.message_dict) == {"credit_author", "credit_source_url"}
    MediaAssetFactory.build(**CC).clean()


def test_api_media_carries_credit() -> None:
    person = PersonFactory()
    chapter = _chapter(person)
    models.ChapterMedia.objects.create(chapter=chapter, media=MediaAssetFactory(**CC), role="cover")
    models.ChapterMedia.objects.create(chapter=chapter, media=MediaAssetFactory(), role="gallery")
    media = APIClient().get("/api/cv/").json()["chapters"][0]["media"]
    assert media[0]["credit"]["license_label"] == "CC BY-SA 3.0"
    assert media[1]["credit"] is None


def test_public_credits_list() -> None:
    person = PersonFactory()
    born = _chapter(person, order=0)
    cc = MediaAssetFactory(**CC)
    models.ChapterMedia.objects.create(chapter=born, media=cc, role="cover")
    # the same asset twice: listed once
    models.ChapterMedia.objects.create(chapter=born, media=cc, role="gallery")
    models.ChapterMedia.objects.create(chapter=born, media=MediaAssetFactory(), role="gallery")
    hidden = [
        ({"visibility": "key"}, "cover", {}),
        ({"is_published": False}, "cover", {}),
        ({}, "attachment", {}),
        ({}, "cover", {"requires_key": True}),
        ({}, "cover", {"is_published": False}),
    ]
    for chapter_kw, role, link_kw in hidden:
        models.ChapterMedia.objects.create(
            chapter=_chapter(person, title="Hidden", **chapter_kw),
            media=MediaAssetFactory(**CC),
            role=role,
            **link_kw,
        )
    unpublished = MediaAssetFactory(**CC, is_published=False)
    models.ChapterMedia.objects.create(chapter=born, media=unpublished, role="gallery")
    body = APIClient().get("/api/media-credits/").json()
    assert body == [{"title": "Born", "title_de": "Geboren", "credit": credit_of(cc)}]
