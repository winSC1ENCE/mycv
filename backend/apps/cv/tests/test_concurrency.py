"""Optimistic concurrency of admin updates and the kept subtype (#162)."""

from __future__ import annotations

import datetime as dt
from typing import Any

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from apps.cv import models

from .factories import PersonFactory

pytestmark = pytest.mark.django_db

URL = "/api/admin/chapters/"
STALE = dt.timedelta(minutes=5)


@pytest.fixture()
def person() -> models.Person:
    return PersonFactory()


@pytest.fixture()
def staff() -> APIClient:
    user = get_user_model().objects.create_user("boss", password="x", is_staff=True)
    client = APIClient()
    client.force_authenticate(user)
    return client


def chapter_of(person: models.Person, **kw: Any) -> models.Chapter:
    kw.setdefault("kind", "project")
    kw.setdefault("subtype", "code")
    kw.setdefault("title", "T")
    kw.setdefault("start", dt.date(2020, 1, 1))
    return models.Chapter.objects.create(person=person, **kw)


def test_subtype_kept_on_unchanged_roundtrip(person: models.Person, staff: APIClient) -> None:
    chapter = chapter_of(person)
    detail = f"{URL}{chapter.id}/"
    body = staff.get(detail).json()
    assert body["subtype"] == "code"
    assert staff.put(detail, body, format="json").status_code == 200
    assert staff.patch(detail, {"title": "New"}, format="json").status_code == 200
    chapter.refresh_from_db()
    assert chapter.subtype == "code"


def test_read_exposes_updated_at(person: models.Person, staff: APIClient) -> None:
    chapter = chapter_of(person)
    body = staff.get(f"{URL}{chapter.id}/").json()
    assert body["updated_at"]
    # read only: a client cannot write it
    resp = staff.patch(f"{URL}{chapter.id}/", {"updated_at": "2000-01-01T00:00:00Z"}, format="json")
    assert resp.status_code == 200
    chapter.refresh_from_db()
    assert chapter.updated_at.year != 2000


def test_equal_token_saves(person: models.Person, staff: APIClient) -> None:
    chapter = chapter_of(person)
    detail = f"{URL}{chapter.id}/"
    token = staff.get(detail).json()["updated_at"]
    resp = staff.patch(detail, {"title": "A", "expected_updated_at": token}, format="json")
    assert resp.status_code == 200
    assert resp.json()["title"] == "A"
    # the new token works for the next save, the old one is now stale
    fresh = resp.json()["updated_at"]
    assert fresh != token
    ok = staff.patch(detail, {"title": "B", "expected_updated_at": fresh}, format="json")
    assert ok.status_code == 200


def test_newer_record_gives_409_and_is_not_saved(person: models.Person, staff: APIClient) -> None:
    chapter = chapter_of(person)
    detail = f"{URL}{chapter.id}/"
    token = staff.get(detail).json()["updated_at"]
    models.Chapter.objects.get(pk=chapter.pk).save()  # a script saves meanwhile
    models.Chapter.objects.filter(pk=chapter.pk).update(summary="from script")
    resp = staff.patch(
        detail, {"summary": "from form", "expected_updated_at": token}, format="json"
    )
    assert resp.status_code == 409
    body = resp.json()
    assert body["code"] == "stale_update"
    assert body["detail"]
    assert body["current_updated_at"]
    chapter.refresh_from_db()
    assert chapter.summary == "from script"
    put = staff.put(
        detail, {**staff.get(detail).json(), "expected_updated_at": token}, format="json"
    )
    assert put.status_code == 409


def test_missing_or_empty_token_is_not_checked(person: models.Person, staff: APIClient) -> None:
    chapter = chapter_of(person)
    detail = f"{URL}{chapter.id}/"
    assert staff.patch(detail, {"title": "A"}, format="json").status_code == 200
    resp = staff.patch(detail, {"title": "B", "expected_updated_at": ""}, format="json")
    assert resp.status_code == 200
    resp = staff.patch(detail, {"title": "C", "expected_updated_at": None}, format="json")
    assert resp.status_code == 200


@pytest.mark.parametrize("token", ["garbage", "2020-01-01T00:00:00"])
def test_malformed_token_is_400(person: models.Person, staff: APIClient, token: str) -> None:
    chapter = chapter_of(person)
    resp = staff.patch(
        f"{URL}{chapter.id}/", {"title": "A", "expected_updated_at": token}, format="json"
    )
    assert resp.status_code == 400
    assert "expected_updated_at" in resp.json()


def test_person_update_409(staff: APIClient, person: models.Person) -> None:
    detail = f"/api/cv/{person.slug}/"
    token = staff.get("/api/admin/cv/").json()["updated_at"]
    assert token
    ok = staff.patch(detail, {"title": "A", "expected_updated_at": token}, format="json")
    assert ok.status_code == 200
    assert ok.json()["updated_at"] != token
    stale = staff.patch(detail, {"title": "B", "expected_updated_at": token}, format="json")
    assert stale.status_code == 409
    assert stale.json()["code"] == "stale_update"
    person.refresh_from_db()
    assert person.title == "A"
    assert staff.patch(detail, {"title": "C"}, format="json").status_code == 200
