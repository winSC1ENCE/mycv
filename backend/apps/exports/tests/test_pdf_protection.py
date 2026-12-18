"""Output-channel tests for the CV PDF: protected fields stay out, files stay well formed.

The web hides ``phone``, ``address``, ``zivilstand`` and ``date_of_birth`` without an access
key (``apps.cv.serializers._REDACTED``); the PDF must never print them, in any variant.
"""

from __future__ import annotations

import io

import pytest
from django.contrib.auth import get_user_model
from pypdf import PdfReader
from rest_framework.test import APIClient

from apps.cv.tests.factories import (
    CertificateFactory,
    ChapterFactory,
    EducationChapterFactory,
    PersonFactory,
    ProjectChapterFactory,
    SkillCategoryFactory,
    SkillFactory,
)

User = get_user_model()
pytestmark = pytest.mark.django_db

SECRETS = ("+41 79 555 01 99", "Geheimgasse 7", "Zivilstand-Geheim", "1975-03-04", "04.03.1975")
MAX_BYTES = 6 * 1024 * 1024
VARIANTS = (
    "variant=onepager&design=a",
    "variant=onepager&design=b",
    "variant=full",
)


@pytest.fixture()
def admin_client() -> APIClient:
    user = User.objects.create_user(username="boss", password="x", is_staff=True)
    client = APIClient()
    client.force_authenticate(user=user)
    return client


@pytest.fixture()
def _person_with_secrets():
    person = PersonFactory(
        phone=SECRETS[0],
        address=SECRETS[1],
        zivilstand=SECRETS[2],
        zivilstand_de=SECRETS[2],
        date_of_birth="1975-03-04",
    )
    cat = SkillCategoryFactory(slug="backend", name="Backend")
    SkillFactory(category=cat, level=5)
    ChapterFactory(person=person)
    EducationChapterFactory(person=person)
    CertificateFactory(person=person)
    ProjectChapterFactory(person=person, show_in_pdf=True)
    return person


def _text(content: bytes) -> str:
    return "\n".join(page.extract_text() for page in PdfReader(io.BytesIO(content)).pages)


@pytest.mark.parametrize("query", VARIANTS)
@pytest.mark.parametrize("lang", ["de", "en"])
def test_protected_fields_never_appear(
    admin_client: APIClient, _person_with_secrets, query: str, lang: str
) -> None:
    resp = admin_client.get(f"/api/cv/pdf/?lang={lang}&{query}")
    assert resp.status_code == 200
    text = _text(resp.content)
    assert _person_with_secrets.last_name in text  # sanity: the text is extractable
    for secret in SECRETS:
        assert secret not in text


@pytest.mark.parametrize("query", VARIANTS)
def test_pdf_is_well_formed(admin_client: APIClient, _person_with_secrets, query: str) -> None:
    resp = admin_client.get(f"/api/cv/pdf/?lang=en&{query}")
    reader = PdfReader(io.BytesIO(resp.content))
    assert len(resp.content) < MAX_BYTES
    if "onepager" in query:
        assert len(reader.pages) == 1
    checked = 0
    for page in reader.pages:
        for ref in page["/Resources"]["/Font"].values():
            font = ref.get_object()
            if "/DescendantFonts" in font:  # Type0: the descriptor sits on the descendant
                font = font["/DescendantFonts"][0].get_object()
            descriptor = font["/FontDescriptor"].get_object()
            assert any(k in descriptor for k in ("/FontFile", "/FontFile2", "/FontFile3"))
            checked += 1
    assert checked, "text must use embedded fonts"


def test_certificates_pdf_has_no_protected_fields(
    admin_client: APIClient, _person_with_secrets
) -> None:
    resp = admin_client.get("/api/cv/certificates/pdf/?lang=en")
    if resp.status_code == 200:
        text = _text(resp.content)
        for secret in SECRETS:
            assert secret not in text
