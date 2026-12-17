"""Optimistic concurrency for admin updates (lost-update protection, #162).

A client that loaded a record sends the ``updated_at`` it saw as the request
field ``expected_updated_at`` (ISO 8601 with offset, exactly as the API returned
it). If the stored record is newer, the update is refused with ``409`` and the
error code ``stale_update``; nothing is saved. Requests without the field (scripts,
Django admin) are not checked.

The request field was chosen over ``If-Unmodified-Since`` / ``If-Match``: HTTP dates
only have second resolution, so a script that saves within the same second as the
form load would go unnoticed, and a field travels with the JSON body the admin
already builds.
"""

from __future__ import annotations

from typing import Any

from django.utils.dateparse import parse_datetime
from rest_framework import status
from rest_framework.exceptions import APIException, ValidationError
from rest_framework.request import Request
from rest_framework.serializers import BaseSerializer

#: Request field that carries the ``updated_at`` the client loaded.
EXPECTED_FIELD = "expected_updated_at"
#: Machine readable error code of the 409 response.
STALE_CODE = "stale_update"


class StaleUpdate(APIException):
    """The stored record changed after the client loaded it (HTTP 409)."""

    status_code = status.HTTP_409_CONFLICT
    default_code = STALE_CODE
    default_detail = "The record was changed in the meantime. Reload and try again."

    def __init__(self, current_updated_at: Any) -> None:
        super().__init__(
            {
                "detail": self.default_detail,
                "code": STALE_CODE,
                "current_updated_at": current_updated_at,
            }
        )


def check_expected_updated_at(request: Request, instance: Any) -> None:
    """Raise :class:`StaleUpdate` if ``instance`` is newer than the client's copy.

    Args:
        request: The write request; ``expected_updated_at`` is read from its body.
        instance: Stored model instance with an ``updated_at`` timestamp.

    Raises:
        ValidationError: The token is not an ISO 8601 datetime with offset.
        StaleUpdate: ``instance.updated_at`` is later than the token.
    """
    raw = request.data.get(EXPECTED_FIELD)
    if raw in (None, ""):
        return
    expected = parse_datetime(str(raw))
    if expected is None or expected.tzinfo is None:
        raise ValidationError({EXPECTED_FIELD: "Expected an ISO 8601 datetime with offset."})
    if instance.updated_at > expected:
        raise StaleUpdate(instance.updated_at)


class OptimisticLockMixin:
    """ViewSet mixin: check ``expected_updated_at`` before every update is saved."""

    def perform_update(self, serializer: BaseSerializer[Any]) -> None:
        check_expected_updated_at(self.request, serializer.instance)  # type: ignore[attr-defined]
        super().perform_update(serializer)  # type: ignore[misc]
