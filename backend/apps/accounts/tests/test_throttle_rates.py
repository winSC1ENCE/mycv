"""Throttle rate overrides are honoured in DEBUG only, never in production."""

import pytest

from config.settings.base import throttle_rates

DEFAULTS = {"anon": "100/hour", "user": "1000/hour", "login": "5/min"}


def test_defaults_without_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for scope in ("ANON", "USER", "LOGIN"):
        monkeypatch.delenv(f"THROTTLE_{scope}_RATE", raising=False)
    assert throttle_rates(debug=True) == DEFAULTS
    assert throttle_rates(debug=False) == DEFAULTS


def test_env_raises_rates_in_debug(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("THROTTLE_ANON_RATE", "100000/hour")
    monkeypatch.setenv("THROTTLE_LOGIN_RATE", "1000/min")
    rates = throttle_rates(debug=True)
    assert rates["anon"] == "100000/hour"
    assert rates["login"] == "1000/min"
    assert rates["user"] == "1000/hour"


def test_env_ignored_in_production(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("THROTTLE_ANON_RATE", "100000/hour")
    monkeypatch.setenv("THROTTLE_USER_RATE", "100000/hour")
    monkeypatch.setenv("THROTTLE_LOGIN_RATE", "1000/min")
    assert throttle_rates(debug=False) == DEFAULTS
