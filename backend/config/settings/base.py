"""Base Django settings shared by every environment.

Environment-specific overrides live in `dev.py`, `prod.py`, and `test.py`.
All secrets and host-dependent values are read via `django-environ`.
"""

from pathlib import Path

import environ

BASE_DIR = Path(__file__).resolve().parents[2]

env = environ.Env(
    DEBUG=(bool, False),
    ALLOWED_HOSTS=(list, ["localhost", "127.0.0.1"]),
    CORS_ALLOWED_ORIGINS=(list, ["http://localhost:3000"]),
)
environ.Env.read_env(BASE_DIR / ".env")

_DEFAULT_THROTTLE_RATES = {"anon": "100/hour", "user": "1000/hour", "login": "5/min"}


def throttle_rates(debug: bool) -> dict[str, str]:
    """Return the DRF throttle rates, optionally raised for e2e runs.

    The environment variables ``THROTTLE_ANON_RATE``, ``THROTTLE_USER_RATE`` and
    ``THROTTLE_LOGIN_RATE`` (DRF format, e.g. ``100000/hour``) replace the defaults
    only when ``debug`` is true. With ``DEBUG`` off (production) they are ignored.

    Args:
        debug: Value of the ``DEBUG`` setting [Dimensionless].

    Returns:
        Mapping of throttle scope to rate string (requests per period).
    """
    rates = dict(_DEFAULT_THROTTLE_RATES)
    if debug:
        for scope in rates:
            value = env(f"THROTTLE_{scope.upper()}_RATE", default="")
            if value:
                rates[scope] = value
    return rates


SECRET_KEY = env("SECRET_KEY", default="insecure-dev-key-replace-in-prod")
DEBUG = env("DEBUG")
ALLOWED_HOSTS = env("ALLOWED_HOSTS")

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django.contrib.sitemaps",
    "rest_framework",
    "drf_spectacular",
    "corsheaders",
    "django_filters",
    "csp",
    "axes",
    "apps.accounts",
    "apps.cv",
    "apps.exports",
]

AUTH_USER_MODEL = "accounts.User"

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "csp.middleware.CSPMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "axes.middleware.AxesMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

DATABASES = {"default": env.db("DATABASE_URL", default="sqlite:///db.sqlite3")}

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
LANGUAGES = [("en", "English"), ("de", "German")]
TIME_ZONE = "Europe/Zurich"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STATICFILES_STORAGE = "whitenoise.storage.CompressedManifestStaticFilesStorage"
MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

REST_FRAMEWORK = {
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.SessionAuthentication",
    ],
    "DEFAULT_FILTER_BACKENDS": ["django_filters.rest_framework.DjangoFilterBackend"],
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": 50,
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_THROTTLE_CLASSES": [
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
    ],
    "DEFAULT_THROTTLE_RATES": throttle_rates(DEBUG),
}

SPECTACULAR_SETTINGS = {
    "TITLE": "mycv API",
    "DESCRIPTION": "REST API for the mycv interactive CV.",
    "VERSION": "0.1.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "COMPONENT_SPLIT_REQUEST": True,
    "ENUM_NAME_OVERRIDES": {
        "ChapterKindEnum": "apps.cv.models.Chapter.Kind",
        "MediaKindEnum": "apps.cv.models.MediaAsset.Kind",
        "PrecisionEnum": "apps.cv.models.Chapter.Precision",
        "VisibilityEnum": "apps.cv.models.Chapter.Visibility",
        "SpeechKindEnum": "apps.cv.models.SpeechText.Kind",
        "SpeechStatusEnum": "apps.cv.models.SpeechText.Status",
        "AudioLangEnum": "apps.cv.models.SpeechText.Lang",
        # Existing names, pinned so the audio enums above do not rename them.
        "StatusEnum": "apps.cv.models.Readme.Status",
        "LangEnum": ["en", "de"],
        "TypeEnum": ["chapter", "certificate", "person"],
        "RepetitionTypeEnum": ["opening", "sequence"],
    },
}

# Radio audio track (U5): price per 1000 characters for the cost estimate of a plan
# (None hides the cost). The API key is read from the environment at call time only
# (``ELEVENLABS_API_KEY``) and is deliberately not a setting.
# Empty values count as unset: docker-compose passes "${VAR:-}" as an empty string.
_price_raw: str = env.str("ELEVENLABS_PRICE_PER_1K_CHARS", default="").strip()
ELEVENLABS_PRICE_PER_1K_CHARS: float | None = float(_price_raw) if _price_raw else None
ELEVENLABS_PRICE_CURRENCY: str = env.str("ELEVENLABS_PRICE_CURRENCY", default="").strip() or "USD"

CORS_ALLOWED_ORIGINS = env("CORS_ALLOWED_ORIGINS")
CORS_ALLOW_CREDENTIALS = True

SECURE_BROWSER_XSS_FILTER = True
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"

SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_HTTPONLY = False  # frontend reads this to set X-CSRFToken header

AUTHENTICATION_BACKENDS = [
    "axes.backends.AxesStandaloneBackend",
    "django.contrib.auth.backends.ModelBackend",
]

AXES_FAILURE_LIMIT = 5
AXES_COOLOFF_TIME = 1  # hours
AXES_LOCK_OUT_BY_IP_AND_USER = True
AXES_RESET_ON_SUCCESS = True

# Sentry — initialised only when SENTRY_DSN is set so dev/test never require it
SENTRY_DSN = env("SENTRY_DSN", default="")
if SENTRY_DSN:
    try:
        import sentry_sdk
        from sentry_sdk.integrations.django import DjangoIntegration

        sentry_sdk.init(
            dsn=SENTRY_DSN,
            integrations=[DjangoIntegration()],
            traces_sample_rate=env.float("SENTRY_TRACES_RATE", default=0.1),
            environment=env("SENTRY_ENV", default="dev"),
            send_default_pii=False,
        )
    except Exception:
        import logging

        logging.getLogger(__name__).warning("Sentry init failed — continuing without it.")
