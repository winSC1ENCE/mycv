"""Tests for sitemap.xml and robots.txt."""

from __future__ import annotations

import pytest
from rest_framework.test import APIClient

from apps.cv.tests.factories import ProjectChapterFactory

pytestmark = pytest.mark.django_db


def test_sitemap_xml_includes_home(api_client: APIClient) -> None:
    resp = api_client.get("/sitemap.xml")
    assert resp.status_code == 200
    body = resp.content.decode()
    assert "<loc>" in body
    # Static section provides the home URL
    assert body.count("<loc>") >= 1


def test_sitemap_lists_only_the_start_page() -> None:
    ProjectChapterFactory(slug="alpha")
    body = APIClient().get("/sitemap.xml").content.decode()
    assert body.count("<loc>") == 1
    assert "/projects/" not in body


def test_robots_txt_served(api_client: APIClient) -> None:
    resp = api_client.get("/robots.txt")
    assert resp.status_code == 200
    assert resp["Content-Type"].startswith("text/plain")
    body = resp.content.decode()
    assert "User-agent: *" in body
    assert "Sitemap:" in body
