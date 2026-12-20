"""Approve all drafts at once (U5): preview counts, the real call approves."""

from __future__ import annotations

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from apps.cv import models
from apps.cv.audio import hashing, state

from .factories import ChapterFactory, SpeechTextFactory

pytestmark = pytest.mark.django_db

URL = "/api/admin/speech-texts/approve-drafts/"


@pytest.fixture()
def staff() -> APIClient:
    client = APIClient()
    client.force_authenticate(
        get_user_model().objects.create_user("s", password="x", is_staff=True)
    )
    return client


@pytest.fixture()
def texts() -> dict[str, models.SpeechText]:
    chapter = ChapterFactory()
    return {
        "station": SpeechTextFactory(key="role", lang="de"),
        "chapter": SpeechTextFactory(kind="chapter", chapter=chapter, key="", lang="en"),
        "empty": SpeechTextFactory(key="stack", lang="de", text="   "),
        "approved": SpeechTextFactory(key="exp", lang="de", status="approved"),
    }


def test_preview_counts_without_changing(
    staff: APIClient, texts: dict[str, models.SpeechText]
) -> None:
    res = staff.post(URL, {"preview": True}, format="json")
    assert res.status_code == 200
    assert res.json() == {"count": 2, "preview": True}
    assert models.SpeechText.objects.filter(status="draft").count() == 3


def test_approves_drafts_with_text_only(
    staff: APIClient, texts: dict[str, models.SpeechText]
) -> None:
    res = staff.post(URL, {}, format="json")
    assert res.json() == {"count": 2, "preview": False}
    station, chapter, empty, approved = (
        models.SpeechText.objects.get(pk=texts[k].pk)
        for k in ("station", "chapter", "empty", "approved")
    )
    assert station.status == chapter.status == "approved"
    assert station.approved_at is not None and station.approved_source_hash == ""
    assert chapter.chapter is not None
    assert chapter.approved_source_hash == hashing.chapter_source_hash(chapter.chapter, "en")
    assert not state.is_stale(chapter)
    assert empty.status == "draft"
    assert approved.approved_at == texts["approved"].approved_at


def test_requires_staff(texts: dict[str, models.SpeechText]) -> None:
    assert APIClient().post(URL, {}, format="json").status_code in (401, 403)
    assert models.SpeechText.objects.filter(status="draft").count() == 3


def test_rejects_invalid_preview(staff: APIClient) -> None:
    assert staff.post(URL, {"preview": "x"}, format="json").status_code == 400
