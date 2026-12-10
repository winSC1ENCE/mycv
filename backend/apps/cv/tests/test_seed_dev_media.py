"""Tests for the development command ``seed_dev_media``."""

from __future__ import annotations

from io import StringIO
from pathlib import Path
from typing import Any

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import Client

from apps.cv import models

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def media_root(settings: Any, tmp_path: Path) -> Path:
    settings.MEDIA_ROOT = tmp_path
    settings.DEBUG = True
    return tmp_path


def _seed() -> str:
    call_command("load_cv_seed")
    out = StringIO()
    call_command("seed_dev_media", stdout=out)
    return out.getvalue()


def test_refuses_without_debug(settings: Any) -> None:
    settings.DEBUG = False
    call_command("load_cv_seed")
    with pytest.raises(CommandError, match="Development only"):
        call_command("seed_dev_media")


def test_seeds_media_certificates_and_chapters(media_root: Path) -> None:
    out = _seed()
    assert "?key=" in out
    demo = models.MediaAsset.objects.filter(alt_text__startswith="Demo: ")
    sizes = {(a.width, a.height) for a in demo if a.kind == "image"}
    assert {(1600, 900), (900, 1600), (3000, 2000), (240, 160), (600, 300)} <= sizes
    assert demo.filter(kind="document").exclude(preview="").exists()
    assert all(a.variants for a in demo if a.kind == "image" and (a.width or 0) > 400)
    kinds = set(
        models.Chapter.objects.filter(slug__startswith="demo-").values_list("kind", flat=True)
    )
    assert kinds == {"hobby", "project", "milestone"}
    certs = models.Certificate.objects.filter(issuer="Demo Institute")
    assert certs.count() == 3 and certs.filter(media__isnull=True).count() == 1
    assert models.ChapterMedia.objects.filter(role="gallery").count() >= 15
    assert models.Technology.objects.get(slug="git").show_in_radio is False


def test_public_api_shows_public_gallery_without_key() -> None:
    _seed()
    body = Client().get("/api/cv/").json()
    radio = next(c for c in body["chapters"] if c["slug"] == "demo-radio")
    assert len(radio["media"]) == 7 and all(m["url"] for m in radio["media"])
    slugs = {c["slug"] for c in body["chapters"]}
    assert "demo-secret" not in slugs and "demo-private" not in slugs


def test_rerun_replaces_and_remove_cleans_up(media_root: Path) -> None:
    _seed()
    first = models.MediaAsset.objects.filter(alt_text__startswith="Demo: ").count()
    call_command("seed_dev_media", stdout=StringIO())
    assert models.MediaAsset.objects.filter(alt_text__startswith="Demo: ").count() == first
    assert models.AccessKey.objects.filter(label__startswith="Demo key").count() == 1
    call_command("seed_dev_media", "--remove", stdout=StringIO())
    assert not models.MediaAsset.objects.filter(alt_text__startswith="Demo: ").exists()
    assert not models.Chapter.objects.filter(slug__startswith="demo-").exists()
    assert not models.Certificate.objects.filter(issuer="Demo Institute").exists()
    assert not [p for p in media_root.rglob("*") if p.is_file()]


def test_refuses_without_person() -> None:
    with pytest.raises(CommandError, match="No person"):
        call_command("seed_dev_media")


def test_seeds_without_work_and_education_chapters() -> None:
    from apps.cv.tests.factories import PersonFactory

    PersonFactory()
    call_command("seed_dev_media", stdout=StringIO())
    assert not models.Certificate.objects.filter(chapter__kind__in=["work", "education"]).exists()
    assert models.Chapter.objects.filter(slug="demo-radio").exists()
