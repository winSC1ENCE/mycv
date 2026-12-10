"""Tests for protected media delivery (public / key / private)."""

from __future__ import annotations

import datetime as dt
from pathlib import Path
from typing import Any

import pytest
from django.core.files.base import ContentFile
from django.test import Client
from django.utils import timezone

from apps.cv import media_access, models
from apps.cv.tests.factories import (
    AccessKeyFactory,
    CertificateFactory,
    EducationFactory,
    ExperienceFactory,
    MediaAssetFactory,
    PersonFactory,
    ProjectFactory,
)

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def media_root(settings: Any, tmp_path: Path) -> Path:
    settings.MEDIA_ROOT = tmp_path
    return tmp_path


def _asset(name: str = "a.png") -> models.MediaAsset:
    return MediaAssetFactory(file=ContentFile(b"DATA", name=name))


def _chapter(visibility: str) -> models.Chapter:
    return models.Chapter.objects.create(
        person=PersonFactory(),
        kind="work",
        title="T",
        start=dt.date(2020, 1, 1),
        visibility=visibility,
    )


def _link(asset: models.MediaAsset, visibility: str, role: str) -> None:
    models.ChapterMedia.objects.create(chapter=_chapter(visibility), media=asset, role=role)


def _url(asset: models.MediaAsset) -> str:
    return f"/media/{asset.file.name}"


def _staff_client() -> Client:
    from django.contrib.auth import get_user_model

    user = get_user_model().objects.create_user("s", password="x", is_staff=True)
    client = Client()
    client.force_login(user)
    return client


def _valid_key() -> str:
    return AccessKeyFactory(
        person=PersonFactory(), expires_at=timezone.now() + dt.timedelta(days=1)
    ).token


# ---------------------------------------------------------------- levels


def test_person_photo_is_public() -> None:
    asset = _asset()
    PersonFactory(photo=asset)
    response = Client().get(_url(asset))
    assert response.status_code == 200
    assert b"".join(response.streaming_content) == b"DATA"
    assert response["Cache-Control"] == "public, max-age=3600"
    assert response["X-Content-Type-Options"] == "nosniff"


def test_photo_funny_is_public() -> None:
    asset = _asset()
    PersonFactory(photo_funny=asset)
    assert media_access.media_level(asset) == "public"


def test_public_chapter_cover_is_public() -> None:
    asset = _asset()
    _link(asset, "public", "cover")
    assert Client().get(_url(asset)).status_code == 200


def test_public_chapter_gallery_is_public() -> None:
    asset = _asset()
    _link(asset, "public", "gallery")
    assert media_access.media_level(asset) == "public"
    assert Client().get(_url(asset)).status_code == 200


def test_public_chapter_attachment_needs_key() -> None:
    asset = _asset()
    _link(asset, "public", "attachment")
    assert media_access.media_level(asset) == "key"


@pytest.mark.parametrize("role", ["cover", "gallery"])
def test_key_only_photo_in_public_chapter_needs_key(role: str) -> None:
    asset = _asset()
    models.ChapterMedia.objects.create(
        chapter=_chapter("public"), media=asset, role=role, requires_key=True
    )
    assert media_access.media_level(asset) == "key"
    assert Client().get(_url(asset)).status_code == 404


def test_key_only_photo_in_private_chapter_stays_private() -> None:
    asset = _asset()
    models.ChapterMedia.objects.create(
        chapter=_chapter("private"), media=asset, role="cover", requires_key=True
    )
    assert media_access.media_level(asset) == "private"


@pytest.mark.parametrize("role", ["cover", "gallery"])
def test_chapter_link_replaces_legacy_project_reference(role: str) -> None:
    asset = _asset()
    ProjectFactory().media.add(asset)
    _link(asset, "public", role)
    assert media_access.media_level(asset) == "public"
    _link(asset, "key", "gallery")
    assert media_access.media_level(asset) == "key"


def test_certificate_stays_key_with_public_chapter_link() -> None:
    asset = _asset("c.pdf")
    CertificateFactory(media=asset)
    _link(asset, "public", "cover")
    assert media_access.media_level(asset) == "key"


def test_key_chapter_cover_needs_key() -> None:
    asset = _asset()
    _link(asset, "key", "cover")
    assert media_access.media_level(asset) == "key"


def test_private_chapter_media_is_private() -> None:
    asset = _asset()
    _link(asset, "private", "cover")
    assert media_access.media_level(asset) == "private"


def test_legacy_references_need_key() -> None:
    cert, exp, edu, proj = _asset("c.pdf"), _asset("e.png"), _asset("d.png"), _asset("p.png")
    CertificateFactory(media=cert)
    ExperienceFactory(media=exp)
    EducationFactory(media=edu)
    ProjectFactory().media.add(proj)
    for asset in (cert, exp, edu, proj):
        assert media_access.media_level(asset) == "key"


def test_unreferenced_asset_needs_key() -> None:
    assert media_access.media_level(_asset()) == "key"


def test_strictest_level_wins() -> None:
    asset = _asset()
    PersonFactory(photo=asset)
    _link(asset, "public", "attachment")
    assert media_access.media_level(asset) == "key"
    assert Client().get(_url(asset)).status_code == 404


# ---------------------------------------------------------------- key files


def test_key_file_without_key_is_404() -> None:
    asset = _asset()
    assert Client().get(_url(asset)).status_code == 404


def test_access_key_in_url_is_no_longer_accepted() -> None:
    asset = _asset()
    assert Client().get(_url(asset), {"key": _valid_key()}).status_code == 404
    assert Client().get(_url(asset), {"key": "nope"}).status_code == 404


def test_key_file_signed_url() -> None:
    asset = _asset()
    url = media_access.signed_media_url(asset.file.name)
    assert url.startswith(f"/media/{asset.file.name}?sig=")
    response = Client().get(url)
    assert response.status_code == 200
    assert response["Cache-Control"] == "private, no-store"
    assert "key=" not in url
    assert response["X-Content-Type-Options"] == "nosniff"


def test_signature_is_bound_to_path() -> None:
    first, second = _asset("a.png"), _asset("b.png")
    token = media_access.sign_media_path(first.file.name)
    assert Client().get(_url(second), {"sig": token}).status_code == 404
    assert Client().get(_url(first), {"sig": "garbage"}).status_code == 404


def test_signature_expires(settings: Any) -> None:
    asset = _asset()
    token = media_access.sign_media_path(asset.file.name)
    settings.MEDIA_URL_TTL = -1
    assert Client().get(_url(asset), {"sig": token}).status_code == 404


def test_key_file_staff_is_200() -> None:
    assert _staff_client().get(_url(_asset())).status_code == 200


# ---------------------------------------------------------------- private


def test_private_never_for_key_or_signature() -> None:
    asset = _asset()
    _link(asset, "private", "cover")
    sig = media_access.sign_media_path(asset.file.name)
    assert Client().get(_url(asset)).status_code == 404
    assert Client().get(_url(asset), {"key": _valid_key()}).status_code == 404
    assert Client().get(_url(asset), {"sig": sig}).status_code == 404


def test_private_staff_is_200() -> None:
    asset = _asset()
    _link(asset, "private", "cover")
    response = _staff_client().get(_url(asset))
    assert response.status_code == 200
    assert response["Cache-Control"] == "private, no-store"


# ---------------------------------------------------------------- paths


@pytest.mark.parametrize(
    "path",
    [
        "../secret.txt",
        "uploads/../../etc/passwd",
        "uploads//x.png",
        "uploads/./x.png",
        "/etc/passwd",
        "uploads\\x.png",
        "uploads/x\x00.png",
        "",
    ],
)
def test_clean_media_path_rejects(path: str) -> None:
    assert media_access.clean_media_path(path) is None


def test_clean_media_path_accepts_plain() -> None:
    assert media_access.clean_media_path("uploads/2026/12/a.png") == "uploads/2026/12/a.png"


def test_traversal_and_unknown_are_404(media_root: Path) -> None:
    (media_root.parent / "outside.txt").write_text("x")
    client = Client()
    assert client.get("/media/../outside.txt").status_code == 404
    assert client.get("/media/uploads/%2e%2e/outside.txt").status_code == 404
    assert client.get("/media/uploads/2026/12/unknown.png").status_code == 404
    assert client.get("/media/").status_code == 404


def test_missing_file_on_disk_is_404(media_root: Path) -> None:
    asset = _asset()
    PersonFactory(photo=asset)
    (media_root / asset.file.name).unlink()
    assert Client().get(_url(asset)).status_code == 404


def test_post_is_405() -> None:
    asset = _asset()
    PersonFactory(photo=asset)
    assert Client().post(_url(asset)).status_code == 405


# ---------------------------------------------------------------- urls


def test_media_url_levels(settings: Any) -> None:
    asset = _asset()
    assert media_access.media_url(asset, access_granted=False, level="public") == asset.file.url
    assert media_access.media_url(asset, access_granted=False, level="key") is None
    signed = media_access.media_url(asset, access_granted=True, level="key")
    assert signed is not None and signed.startswith(f"{asset.file.url}?sig=")
    assert media_access.media_url(asset, access_granted=False) is None  # computed: key
    PersonFactory(photo=asset)
    assert media_access.media_url(asset, access_granted=False) == asset.file.url


def test_media_url_without_file_is_none() -> None:
    assert media_access.media_url(models.MediaAsset(), access_granted=True) is None


def test_upload_name_is_random_and_keeps_extension() -> None:
    first = models.upload_to_random(models.MediaAsset(), "Zeugnis Meier.PDF")
    second = models.upload_to_random(models.MediaAsset(), "Zeugnis Meier.PDF")
    assert first != second
    assert first.startswith("uploads/") and first.endswith(".pdf")
    assert "Zeugnis" not in first
    assert models.upload_to_random(models.MediaAsset(), "noext").endswith("noext") is False
