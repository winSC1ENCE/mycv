"""Tests for the certificates PDF export (work and education chapter attachments)."""

from __future__ import annotations

import datetime as dt
import io
from pathlib import Path
from unittest.mock import patch

import pytest
from django.contrib.auth import get_user_model
from PIL import Image
from pypdf import PdfReader, PdfWriter
from rest_framework.test import APIClient

from apps.cv import models
from apps.cv.tests.factories import (
    ChapterFactory,
    EducationChapterFactory,
    MediaAssetFactory,
    PersonFactory,
)

User = get_user_model()
pytestmark = pytest.mark.django_db

URL = "/api/cv/certificates/pdf/"


def _png() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (8, 8), (14, 116, 144)).save(buf, "PNG")
    return buf.getvalue()


def _pdf() -> bytes:
    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def _image_media(**kw):
    return MediaAssetFactory(
        kind=models.MediaAsset.Kind.IMAGE, file__filename="cert.png", file__data=_png(), **kw
    )


def _doc_media(**kw):
    return MediaAssetFactory(
        kind=models.MediaAsset.Kind.DOCUMENT, file__filename="cert.pdf", file__data=_pdf(), **kw
    )


@pytest.fixture()
def admin_client() -> APIClient:
    user = User.objects.create_user(username="admin", password="x", is_staff=True)
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def _attach(chapter: models.Chapter, media: models.MediaAsset, role: str = "attachment") -> None:
    models.ChapterMedia.objects.create(chapter=chapter, media=media, role=role)


@pytest.fixture()
def _person_with_certs(settings, tmp_path):
    """A person whose chapter attachments exercise every branch."""
    settings.MEDIA_ROOT = str(tmp_path)
    person = PersonFactory()
    # Work: image attachment, ongoing (Present), with a location and a German title.
    work = ChapterFactory(
        person=person,
        title="Engineer",
        title_de="Ingenieur",
        organisation="ACME",
        location="Bern",
        end=None,
        order=0,
    )
    _attach(work, _image_media())
    # Work: image attachment, finished (date range), no location.
    done = ChapterFactory(
        person=person, organisation="BetaCorp", end=dt.date(2022, 12, 31), order=1
    )
    _attach(done, _image_media())
    # Work: video attachment and a cover image are skipped.
    skipped = ChapterFactory(person=person, order=2)
    _attach(skipped, MediaAssetFactory(kind=models.MediaAsset.Kind.VIDEO))
    _attach(skipped, _image_media(), role="cover")
    # Education: PDF attachment with end and location, pages appended after the header.
    edu = EducationChapterFactory(
        person=person,
        organisation="ETH",
        location="Zürich",
        end=dt.date(2021, 6, 30),
        order=0,
    )
    _attach(edu, _doc_media())
    # Education: image attachment, no end, no location.
    edu2 = EducationChapterFactory(person=person, organisation="BFH", end=None, order=1)
    _attach(edu2, _image_media())
    # Education: video attachment is skipped.
    _attach(EducationChapterFactory(person=person, order=2), MediaAssetFactory(kind="video"))
    return person


class TestPermissionsAndValidation:
    def test_anon_forbidden(self, api_client: APIClient) -> None:
        assert api_client.get(URL).status_code == 403

    def test_non_staff_forbidden(self, api_client: APIClient) -> None:
        api_client.force_authenticate(user=User.objects.create_user(username="u", password="x"))
        assert api_client.get(URL).status_code == 403

    def test_invalid_lang_400(self, admin_client: APIClient) -> None:
        assert admin_client.get(f"{URL}?lang=fr").status_code == 400

    def test_no_published_person_404(self, admin_client: APIClient) -> None:
        assert admin_client.get(URL).status_code == 404

    def test_no_attachments_404(self, admin_client: APIClient) -> None:
        person = PersonFactory()
        ChapterFactory(person=person)  # entries without an attachment
        EducationChapterFactory(person=person)
        assert admin_client.get(URL).status_code == 404


class TestRendering:
    def test_merged_pdf_en(self, admin_client: APIClient, _person_with_certs) -> None:
        resp = admin_client.get(f"{URL}?lang=en")
        assert resp.status_code == 200
        assert resp["Content-Type"] == "application/pdf"
        assert resp.content[:4] == b"%PDF"
        assert "_Certificates_EN.pdf" in resp["Content-Disposition"]
        # cover + 4 entry headers (2 image exp, 1 doc edu, 1 image edu) + 1 appended doc page.
        pages = len(PdfReader(io.BytesIO(resp.content)).pages)
        assert pages >= 6

    def test_merged_pdf_de(self, admin_client: APIClient, _person_with_certs) -> None:
        resp = admin_client.get(f"{URL}?lang=de")
        assert resp.status_code == 200
        assert "_Certificates_DE.pdf" in resp["Content-Disposition"]

    def test_renders_share_one_font_config(
        self, admin_client: APIClient, _person_with_certs
    ) -> None:
        """Fonts are decompressed once per request, not once per rendered document."""
        with patch("apps.exports.views._render_pdf", return_value=_pdf()) as mock_render:
            resp = admin_client.get(f"{URL}?lang=en")
        assert resp.status_code == 200
        assert mock_render.call_count == 5  # cover + 4 entry headers
        configs = {id(call.kwargs["font_config"]) for call in mock_render.call_args_list}
        assert len(configs) == 1
        assert mock_render.call_args.kwargs["font_config"] is not None


class TestMissingFiles:
    def test_missing_media_file_returns_400(
        self, admin_client: APIClient, _person_with_certs
    ) -> None:
        media = models.MediaAsset.objects.filter(kind=models.MediaAsset.Kind.DOCUMENT).first()
        assert media is not None
        Path(media.file.path).unlink()
        resp = admin_client.get(f"{URL}?lang=en")
        assert resp.status_code == 400
        assert media.file.name in resp.json()["missing_files"]
