"""Tests for the chapter media admin API (``/api/admin/chapters/<id>/media/``)."""

from __future__ import annotations

import datetime as dt
import io
from pathlib import Path
from typing import Any

import pytest
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from rest_framework.test import APIClient

from apps.cv import admin_chapter_media, models

from .factories import MediaAssetFactory, PersonFactory

PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06"
    b"\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\rIDATx\x9cc\xf8\xff\xff?\x00\x05\xfe"
    b"\x02\xfe\xa7\x9a\xa0\xa0\x00\x00\x00\x00IEND\xaeB`\x82"
)


@pytest.fixture(autouse=True)
def media_root(settings: Any, tmp_path: Path) -> Path:
    settings.MEDIA_ROOT = tmp_path
    return tmp_path


@pytest.fixture()
def chapter(db: None) -> models.Chapter:
    return models.Chapter.objects.create(
        person=PersonFactory(), kind="work", title="T", start=dt.date(2020, 1, 1)
    )


@pytest.fixture()
def staff() -> APIClient:
    user = get_user_model().objects.create_user("boss", password="x", is_staff=True)
    client = APIClient()
    client.force_authenticate(user)
    return client


def url(chapter: models.Chapter, pk: int | None = None) -> str:
    base = f"/api/admin/chapters/{chapter.pk}/media/"
    return base if pk is None else f"{base}{pk}/"


def upload(name: str = "a.png", content: bytes = PNG) -> SimpleUploadedFile:
    return SimpleUploadedFile(name, content)


def test_requires_staff(chapter: models.Chapter) -> None:
    assert APIClient().get(url(chapter)).status_code in (401, 403)
    user = get_user_model().objects.create_user("u", password="x")
    client = APIClient()
    client.force_authenticate(user)
    assert client.get(url(chapter)).status_code == 403
    assert client.patch(url(chapter, 1), {}, format="json").status_code == 403


def test_list_empty_and_unknown_chapter(chapter: models.Chapter, staff: APIClient) -> None:
    assert staff.get(url(chapter)).json() == []
    assert staff.get("/api/admin/chapters/999/media/").status_code == 404
    assert staff.post("/api/admin/chapters/999/media/", {}, format="json").status_code == 404


def test_upload_creates_asset_and_link(chapter: models.Chapter, staff: APIClient) -> None:
    resp = staff.post(
        url(chapter), {"file": upload(), "alt_text": "Foto", "role": "gallery"}, format="multipart"
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["role"] == "gallery"
    assert body["order"] == 0
    assert body["media"]["kind"] == "image"
    assert body["media"]["alt_text"] == "Foto"
    # gallery of a public chapter is public (#140): plain URL without signature
    assert body["media"]["url"].startswith("/media/uploads/")
    assert "sig=" not in body["media"]["url"]
    asset = models.MediaAsset.objects.get(pk=body["media"]["id"])
    assert asset.file.name.startswith("uploads/")
    assert staff.get(url(chapter)).json()[0]["id"] == body["id"]


def test_upload_pdf_is_document_and_order_appends(
    chapter: models.Chapter, staff: APIClient
) -> None:
    staff.post(url(chapter), {"file": upload()}, format="multipart")
    resp = staff.post(url(chapter), {"file": upload("D.PDF", b"%PDF-1.4")}, format="multipart")
    assert resp.status_code == 201
    assert resp.json()["media"]["kind"] == "document"
    assert resp.json()["order"] == 1
    assert resp.json()["role"] == "attachment"


def test_upload_rejects_type_and_size(
    chapter: models.Chapter, staff: APIClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    bad = staff.post(url(chapter), {"file": upload("x.exe", b"MZ")}, format="multipart")
    assert bad.status_code == 400
    assert "file" in bad.json()
    monkeypatch.setattr(admin_chapter_media, "MAX_UPLOAD_BYTES", 4)
    big = staff.post(url(chapter), {"file": upload()}, format="multipart")
    assert big.status_code == 400
    assert "too large" in big.json()["file"][0]
    assert models.MediaAsset.objects.count() == 0


def test_requires_exactly_one_source(chapter: models.Chapter, staff: APIClient) -> None:
    assert staff.post(url(chapter), {}, format="json").status_code == 400
    asset = MediaAssetFactory()
    both = staff.post(url(chapter), {"media_id": asset.pk, "file": upload()}, format="multipart")
    assert both.status_code == 400


def test_link_existing_asset(chapter: models.Chapter, staff: APIClient) -> None:
    asset = MediaAssetFactory()
    resp = staff.post(
        url(chapter), {"media_id": asset.pk, "alt_text": "neu", "order": 5}, format="json"
    )
    assert resp.status_code == 201
    assert resp.json()["order"] == 5
    assert resp.json()["media"]["alt_text"] == "neu"
    again = staff.post(url(chapter), {"media_id": asset.pk}, format="json")
    assert again.status_code == 400
    assert "media_id" in again.json()
    assert staff.post(url(chapter), {"media_id": 9999}, format="json").status_code == 400


def test_link_existing_without_alt_text_keeps_it(chapter: models.Chapter, staff: APIClient) -> None:
    asset = MediaAssetFactory(alt_text="keep")
    staff.post(url(chapter), {"media_id": asset.pk}, format="json")
    asset.refresh_from_db()
    assert asset.alt_text == "keep"


def test_new_cover_demotes_old_cover(chapter: models.Chapter, staff: APIClient) -> None:
    first = staff.post(url(chapter), {"file": upload(), "role": "cover"}, format="multipart")
    second = staff.post(url(chapter), {"file": upload(), "role": "cover"}, format="multipart")
    assert second.json()["role"] == "cover"
    roles = {m["id"]: m["role"] for m in staff.get(url(chapter)).json()}
    assert roles[first.json()["id"]] == "gallery"
    assert roles[second.json()["id"]] == "cover"
    # Cover of another chapter stays untouched.
    other = models.Chapter.objects.create(
        person=chapter.person, kind="work", title="O", start=dt.date(2020, 1, 1)
    )
    staff.post(url(other), {"file": upload(), "role": "cover"}, format="multipart")
    assert models.ChapterMedia.objects.filter(role="cover").count() == 2


def test_patch_role_order_alt_text(chapter: models.Chapter, staff: APIClient) -> None:
    a = staff.post(url(chapter), {"file": upload(), "role": "cover"}, format="multipart").json()
    b = staff.post(url(chapter), {"file": upload()}, format="multipart").json()
    resp = staff.patch(url(chapter, b["id"]), {"role": "cover", "order": 7, "alt_text": "x"})
    assert resp.status_code == 200
    assert resp.json()["role"] == "cover"
    assert resp.json()["order"] == 7
    assert resp.json()["media"]["alt_text"] == "x"
    assert models.ChapterMedia.objects.get(pk=a["id"]).role == "gallery"
    only_order = staff.patch(url(chapter, a["id"]), {"order": 1}, format="json")
    assert only_order.json()["role"] == "gallery"
    assert staff.patch(url(chapter, a["id"]), {"role": "bogus"}, format="json").status_code == 400


def test_patch_and_delete_other_chapter_is_404(chapter: models.Chapter, staff: APIClient) -> None:
    other = models.Chapter.objects.create(
        person=chapter.person, kind="work", title="O", start=dt.date(2020, 1, 1)
    )
    link = staff.post(url(other), {"file": upload()}, format="multipart").json()
    assert staff.patch(url(chapter, link["id"]), {"order": 1}, format="json").status_code == 404
    assert staff.delete(url(chapter, link["id"])).status_code == 404


def test_delete_keeps_asset(chapter: models.Chapter, staff: APIClient) -> None:
    link = staff.post(url(chapter), {"file": upload()}, format="multipart").json()
    assert staff.delete(url(chapter, link["id"])).status_code == 204
    assert models.ChapterMedia.objects.count() == 0
    assert models.MediaAsset.objects.filter(pk=link["media"]["id"]).exists()


def test_requires_key_on_create_and_patch(chapter: models.Chapter, staff: APIClient) -> None:
    created = staff.post(
        url(chapter),
        {"file": upload(), "role": "gallery", "requires_key": "true"},
        format="multipart",
    ).json()
    assert created["requires_key"] is True
    plain = staff.post(url(chapter), {"file": upload()}, format="multipart").json()
    assert plain["requires_key"] is False
    resp = staff.patch(url(chapter, created["id"]), {"requires_key": False}, format="json")
    assert resp.status_code == 200 and resp.json()["requires_key"] is False
    assert models.ChapterMedia.objects.get(pk=created["id"]).requires_key is False


def test_patch_credit_validates_with_stored_values(
    chapter: models.Chapter, staff: APIClient
) -> None:
    link = staff.post(url(chapter), {"file": upload(), "role": "cover"}, format="multipart").json()
    assert link["media"]["license"] == "own"
    bad = staff.patch(url(chapter, link["id"]), {"license": "cc-by-sa-3.0"}, format="json")
    assert bad.status_code == 400
    assert set(bad.json()) == {"credit_author", "credit_source_url"}
    assert models.MediaAsset.objects.get(pk=link["media"]["id"]).license == "own"
    ok = staff.patch(
        url(chapter, link["id"]),
        {
            "license": "cc-by-sa-3.0",
            "credit_author": "Roland zh",
            "credit_source_url": "https://commons.wikimedia.org/wiki/File:X.jpg",
            "credit_modified": True,
        },
        format="json",
    )
    assert ok.status_code == 200
    assert ok.json()["media"]["credit_author"] == "Roland zh"
    # later patches keep the stored credit; a change of only the author is checked too
    assert staff.patch(url(chapter, link["id"]), {"order": 3}, format="json").status_code == 200
    empty = staff.patch(url(chapter, link["id"]), {"credit_author": ""}, format="json")
    assert empty.status_code == 400
    bad_url = staff.patch(
        url(chapter, link["id"]), {"credit_source_url": "javascript:alert(1)"}, format="json"
    )
    assert bad_url.status_code == 400
    back = staff.patch(url(chapter, link["id"]), {"license": "own"}, format="json")
    assert back.status_code == 200 and back.json()["media"]["license"] == "own"


def test_patch_role_only_keeps_order(chapter: models.Chapter, staff: APIClient) -> None:
    link = staff.post(url(chapter), {"file": upload(), "order": 3}, format="multipart").json()
    resp = staff.patch(url(chapter, link["id"]), {"role": "gallery"}, format="json")
    assert resp.json()["order"] == 3


def _opaque_png() -> bytes:
    """Opaque 4x3 RGB PNG: auto fit is ``cover`` regardless of PNG plugins loaded."""
    buf = io.BytesIO()
    Image.new("RGB", (4, 3), (200, 10, 10)).save(buf, format="PNG")
    return buf.getvalue()


def test_patch_fit_and_focal_point(chapter: models.Chapter, staff: APIClient) -> None:
    link = staff.post(
        url(chapter), {"file": upload(content=_opaque_png())}, format="multipart"
    ).json()
    assert (link["media"]["fit"], link["media"]["effective_fit"]) == ("auto", "cover")
    resp = staff.patch(
        url(chapter, link["id"]), {"fit": "contain", "focal_x": 0.25, "focal_y": 1}, format="json"
    )
    media = resp.json()["media"]
    assert (media["fit"], media["effective_fit"], media["focal_x"], media["focal_y"]) == (
        "contain",
        "contain",
        0.25,
        1.0,
    )
    for bad in ({"fit": "stretch"}, {"focal_x": 1.5}, {"focal_y": -0.1}):
        assert staff.patch(url(chapter, link["id"]), bad, format="json").status_code == 400
