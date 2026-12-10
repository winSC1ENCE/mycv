"""Tests for WebP variants, PDF previews and fit/focal point of media assets (story #120)."""

from __future__ import annotations

import datetime as dt
import io
from pathlib import Path
from typing import Any

import pytest
from django.core.files.base import ContentFile
from django.core.management import call_command
from django.test import Client
from PIL import Image
from pypdf import PdfWriter

from apps.cv import media_access, media_derive, models
from apps.cv.tests.factories import MediaAssetFactory, PersonFactory

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def media_root(settings: Any, tmp_path: Path) -> Path:
    settings.MEDIA_ROOT = tmp_path
    return tmp_path


def _image(size: tuple[int, int], fmt: str = "JPEG", mode: str = "RGB", **save: Any) -> bytes:
    buffer = io.BytesIO()
    Image.new(mode, size, "red").save(buffer, format=fmt, **save)
    return buffer.getvalue()


def _clear_png(size: tuple[int, int]) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGBA", size, (255, 0, 0, 0)).save(buffer, format="PNG")
    return buffer.getvalue()


def _pdf() -> bytes:
    writer = PdfWriter()
    writer.add_blank_page(width=200, height=300)
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


def _asset(data: bytes, name: str, **extra: Any) -> models.MediaAsset:
    kind = (
        models.MediaAsset.Kind.DOCUMENT if name.endswith(".pdf") else models.MediaAsset.Kind.IMAGE
    )
    return MediaAssetFactory(file=ContentFile(data, name=name), kind=kind, **extra)


def _link(asset: models.MediaAsset, visibility: str, role: str) -> models.Chapter:
    chapter = models.Chapter.objects.create(
        person=PersonFactory(),
        kind="work",
        title="T",
        start=dt.date(2020, 1, 1),
        visibility=visibility,
    )
    models.ChapterMedia.objects.create(chapter=chapter, media=asset, role=role)
    return chapter


def _get(path: str, sig: str | None = None) -> int:
    return Client().get(f"/media/{path}", {"sig": sig} if sig else {}).status_code


# ---------------------------------------------------------------- images


def test_upload_creates_webp_variants_and_dimensions(media_root: Path) -> None:
    asset = _asset(_image((2000, 1000)), "photo.jpg")
    assert (asset.width, asset.height) == (2000, 1000)
    assert [v["width"] for v in asset.variants] == [400, 800, 1600]
    for item in asset.variants:
        assert (media_root / item["path"]).exists()
        assert item["path"].endswith(f"__w{item['width']}.webp")
        with Image.open(media_root / item["path"]) as variant:
            assert variant.format == "WEBP"
            assert variant.width == item["width"]
    assert asset.effective_fit == "cover"
    asset.refresh_from_db()
    assert len(asset.variants) == 3 and asset.derived_for == asset.file.name


def test_image_gets_tiny_blurred_data_uri() -> None:
    import base64

    asset = _asset(_image((2000, 1000)), "photo.jpg")
    prefix = "data:image/webp;base64,"
    assert asset.blur.startswith(prefix)
    raw = base64.b64decode(asset.blur.removeprefix(prefix))
    with Image.open(io.BytesIO(raw)) as tiny:
        assert tiny.format == "WEBP"
        assert tiny.size == (media_derive.BLUR_WIDTH, media_derive.BLUR_WIDTH // 2)
    assert len(asset.blur) < 2000
    pdf = _asset(_pdf(), "doc.pdf")
    assert pdf.blur == ""


def test_small_image_has_no_variants() -> None:
    asset = _asset(_image((300, 200)), "small.png", fit="contain")
    assert asset.variants == []
    assert asset.effective_fit == "contain"


def test_auto_fit_transparent_png_is_contain() -> None:
    asset = _asset(_clear_png((600, 450)), "logo.png")
    assert asset.auto_fit == "contain"


def test_auto_fit_opaque_png_and_palette_transparency() -> None:
    assert _asset(_image((600, 450), "PNG", "RGBA"), "b.png").auto_fit == "cover"
    palette = Image.new("P", (600, 450), 0)
    buffer = io.BytesIO()
    palette.save(buffer, format="PNG", transparency=0)
    assert _asset(buffer.getvalue(), "c.png").auto_fit == "contain"


@pytest.mark.parametrize("size", [(3000, 500), (400, 1000)])
def test_auto_fit_strong_aspect_is_contain(size: tuple[int, int]) -> None:
    assert _asset(_image(size), "wide.jpg").auto_fit == "contain"


def test_explicit_fit_wins_over_auto() -> None:
    asset = _asset(_image((3000, 500)), "wide.jpg", fit="cover")
    assert asset.auto_fit == "contain" and asset.effective_fit == "cover"


def test_animated_gif_has_no_variants() -> None:
    frames = [Image.new("P", (900, 600), i) for i in range(2)]
    buffer = io.BytesIO()
    frames[0].save(buffer, format="GIF", save_all=True, append_images=frames[1:])
    asset = _asset(buffer.getvalue(), "anim.gif")
    assert asset.variants == [] and asset.width == 900


def test_rgba_variants_keep_alpha(media_root: Path) -> None:
    asset = _asset(_clear_png((1000, 800)), "logo.png")
    with Image.open(media_root / asset.variants[0]["path"]) as variant:
        assert variant.mode == "RGBA"


@pytest.mark.parametrize(
    ("name", "data"),
    [("bad.jpg", b"not an image"), ("bad.pdf", b"not a pdf"), ("notes.txt", b"text")],
)
def test_unreadable_or_unsupported_file_has_no_derived_files(name: str, data: bytes) -> None:
    asset = _asset(data, name)
    assert asset.variants == [] and asset.preview == "" and asset.derived_for == asset.file.name


def test_generate_without_file_is_noop() -> None:
    assert media_derive.generate(models.MediaAsset()) is False


def test_replacing_file_regenerates_and_removes_old_files(media_root: Path) -> None:
    asset = _asset(_image((2000, 1000)), "photo.jpg")
    old = [media_root / v["path"] for v in asset.variants]
    asset.file = ContentFile(_image((900, 900)), name="new.jpg")
    asset.save()
    assert [v["width"] for v in asset.variants] == [400, 800]
    assert not any(path.exists() for path in old)


def test_save_with_update_fields_does_not_regenerate() -> None:
    asset = _asset(_image((2000, 1000)), "photo.jpg")
    before = list(asset.variants)
    asset.alt_text = "x"
    asset.save(update_fields=["alt_text"])
    assert asset.variants == before


def test_delete_removes_derived_files(media_root: Path) -> None:
    asset = _asset(_image((2000, 1000)), "photo.jpg")
    paths = [media_root / v["path"] for v in asset.variants]
    asset.delete()
    assert not any(path.exists() for path in paths)


# ---------------------------------------------------------------- pdf


def test_pdf_preview_is_first_page_webp(media_root: Path) -> None:
    asset = _asset(_pdf(), "doc.pdf")
    assert asset.preview.endswith("__preview.webp")
    with Image.open(media_root / asset.preview) as preview:
        assert preview.format == "WEBP"
        assert preview.width == media_derive.PREVIEW_WIDTH
        assert preview.height == 1200


# ---------------------------------------------------------------- access


def test_derived_files_follow_original_level() -> None:
    asset = _asset(_image((2000, 1000)), "photo.jpg")
    _link(asset, "key", "attachment")
    path = asset.variants[0]["path"]
    assert _get(path) == 404
    assert _get(path, "garbage") == 404
    assert _get(path, media_access.sign_media_path(path)) == 200
    # the signature of the original is not valid for a derived file
    assert _get(path, media_access.sign_media_path(asset.file.name)) == 404


def test_public_derived_file_is_public() -> None:
    asset = _asset(_image((2000, 1000)), "photo.jpg")
    PersonFactory(photo=asset)
    response = Client().get(f"/media/{asset.variants[1]['path']}")
    assert response.status_code == 200
    assert response["Cache-Control"] == "public, max-age=3600"


def test_private_derived_file_needs_staff() -> None:
    asset = _asset(_pdf(), "doc.pdf")
    _link(asset, "private", "attachment")
    assert _get(asset.preview, media_access.sign_media_path(asset.preview)) == 404


def test_unknown_derived_name_is_404() -> None:
    asset = _asset(_pdf(), "doc.pdf")
    _link(asset, "key", "attachment")
    stem = asset.file.name.rsplit(".", 1)[0]
    forged = f"{stem}__w9999.webp"
    assert _get(forged, media_access.sign_media_path(forged)) == 404
    assert _get("uploads/none__preview.webp") == 404


def test_staff_may_fetch_derived_file() -> None:
    from django.contrib.auth import get_user_model

    asset = _asset(_pdf(), "doc.pdf")
    _link(asset, "key", "attachment")
    client = Client()
    client.force_login(get_user_model().objects.create_user("s", password="x", is_staff=True))
    assert client.get(f"/media/{asset.preview}").status_code == 200


def test_urls_helpers() -> None:
    asset = _asset(_image((2000, 1000)), "photo.jpg")
    assert media_access.variant_urls(asset, access_granted=False) == []
    granted = media_access.variant_urls(asset, access_granted=True)
    assert [v["width"] for v in granted] == [400, 800, 1600]
    assert all("?sig=" in v["url"] for v in granted)
    assert media_access.preview_url(asset, access_granted=True) is None
    PersonFactory(photo=asset)
    plain = media_access.variant_urls(asset, access_granted=False)
    assert plain and all("?sig=" not in v["url"] for v in plain)


# ---------------------------------------------------------------- api


def _chapters(client: Client, **params: str) -> list[dict[str, Any]]:
    data: list[dict[str, Any]] = client.get("/api/cv/", params).json()["chapters"]
    return data


def test_api_exposes_preview_and_variants_only_with_key() -> None:
    from django.utils import timezone

    from apps.cv.tests.factories import AccessKeyFactory

    person = PersonFactory()
    chapter = models.Chapter.objects.create(
        person=person, kind="work", title="T", start=dt.date(2020, 1, 1), visibility="public"
    )
    pdf = _asset(_pdf(), "doc.pdf")
    img = _asset(_image((2000, 1000)), "photo.jpg", focal_x=0.2, focal_y=0.8)
    for role, asset in (("attachment", pdf), ("attachment", img)):
        models.ChapterMedia.objects.create(chapter=chapter, media=asset, role=role)
    token = AccessKeyFactory(person=person, expires_at=timezone.now() + dt.timedelta(days=1)).token
    anon = {m["kind"]: m for m in _chapters(Client())[0]["media"]}
    assert anon["document"]["preview_url"] is None and anon["image"]["variants"] == []
    granted = {m["kind"]: m for m in _chapters(Client(), key=token)[0]["media"]}
    assert "?sig=" in granted["document"]["preview_url"]
    assert [v["width"] for v in granted["image"]["variants"]] == [400, 800, 1600]
    assert (granted["image"]["width"], granted["image"]["fit"]) == (2000, "cover")
    assert (granted["image"]["focal_x"], granted["image"]["focal_y"]) == (0.2, 0.8)
    for item in (granted["document"]["preview_url"], granted["image"]["variants"][0]["url"]):
        path = item.split("?sig=")[0].removeprefix("/media/")
        assert _get(path) == 404
        assert _get(path, item.split("?sig=")[1]) == 200


def test_api_key_only_photo_shows_blur_without_key() -> None:
    from django.utils import timezone

    from apps.cv.tests.factories import AccessKeyFactory

    person = PersonFactory()
    chapter = models.Chapter.objects.create(
        person=person, kind="hobby", title="T", start=dt.date(2020, 1, 1), visibility="public"
    )
    locked = _asset(_image((2000, 1000)), "locked.jpg")
    open_ = _asset(_image((2000, 1000)), "open.jpg")
    doc = _asset(_pdf(), "doc.pdf")
    models.ChapterMedia.objects.create(
        chapter=chapter, media=locked, role="cover", requires_key=True, order=0
    )
    models.ChapterMedia.objects.create(chapter=chapter, media=open_, role="gallery", order=1)
    models.ChapterMedia.objects.create(
        chapter=chapter, media=doc, role="gallery", requires_key=True, order=2
    )
    token = AccessKeyFactory(person=person, expires_at=timezone.now() + dt.timedelta(days=1)).token
    anon = _chapters(Client())[0]["media"]
    assert [m["requires_key"] for m in anon] == [True, False, True]
    assert anon[0]["url"] is None and anon[0]["variants"] == []
    assert anon[0]["blur"] == locked.blur
    assert anon[1]["url"] and anon[1]["blur"] is None
    assert anon[2]["url"] is None and anon[2]["blur"] is None  # no blur for documents
    granted = _chapters(Client(), key=token)[0]["media"]
    assert "?sig=" in granted[0]["url"] and granted[0]["blur"] is None
    assert _get(locked.file.name) == 404


def test_api_key_only_photo_in_key_chapter_with_staff_has_no_blur() -> None:
    from apps.cv.chapters_api import ChapterMediaSerializer

    chapter = models.Chapter.objects.create(
        person=PersonFactory(), kind="hobby", title="T", start=dt.date(2020, 1, 1)
    )
    link = models.ChapterMedia.objects.create(
        chapter=chapter, media=_asset(_image((800, 600)), "a.jpg"), requires_key=True
    )
    chapter.visibility = "private"
    chapter.save()
    link.refresh_from_db()
    assert ChapterMediaSerializer(link, context={}).data["blur"] is None


def test_certificate_preview_url_follows_key() -> None:
    from apps.cv.chapters_api import ChapterCertificateSerializer
    from apps.cv.tests.factories import CertificateFactory

    chapter = models.Chapter.objects.create(
        person=PersonFactory(), kind="work", title="T", start=dt.date(2020, 1, 1)
    )
    cert = CertificateFactory(media=_asset(_pdf(), "c.pdf"), chapter=chapter)
    bare = CertificateFactory(media=None, chapter=chapter)
    denied = ChapterCertificateSerializer(cert, context={}).data
    granted = ChapterCertificateSerializer(cert, context={"access_granted": True}).data
    assert denied["preview_url"] is None and denied["has_file"] is True
    assert "?sig=" in granted["preview_url"]
    none = ChapterCertificateSerializer(bare, context={"access_granted": True}).data
    assert none["preview_url"] is None and none["has_file"] is False


# ---------------------------------------------------------------- command


def test_command_generates_for_existing_assets(capsys: pytest.CaptureFixture[str]) -> None:
    asset = _asset(_image((2000, 1000)), "photo.jpg")
    models.MediaAsset.objects.filter(pk=asset.pk).update(variants=[], derived_for="")
    models.MediaAsset.objects.create(kind="image")  # no file: ignored
    call_command("generate_media_derivatives")
    assert "Processed 1 asset(s), skipped 0." in capsys.readouterr().out
    asset.refresh_from_db()
    assert len(asset.variants) == 3
    call_command("generate_media_derivatives")
    assert "Processed 0 asset(s), skipped 1." in capsys.readouterr().out
    call_command("generate_media_derivatives", "--force")
    assert "Processed 1 asset(s), skipped 0." in capsys.readouterr().out
    # Images processed before #147 lack the blur and are processed again without --force.
    models.MediaAsset.objects.filter(pk=asset.pk).update(blur="")
    call_command("generate_media_derivatives")
    assert "Processed 1 asset(s), skipped 0." in capsys.readouterr().out
    asset.refresh_from_db()
    assert asset.blur.startswith("data:image/webp;base64,")
