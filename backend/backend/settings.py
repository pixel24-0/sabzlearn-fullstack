"""
Django settings — SabzLearn project (backend/api).

Production-ready defaults:
- every important value comes from an environment variable (or a `.env`
  file next to manage.py — no extra dependency, parsed in pure Python);
- DEBUG defaults to False, SECRET_KEY comes from the environment;
- WhiteNoise serves Django's static files (admin CSS) even without
  collectstatic (USE_FINDERS), so the app runs on any host as-is;
- SQLite database, zero external dependencies besides Django itself;
- DEMO_OTP=True by default because there is no SMS gateway in this
  project — the OTP code is returned by the API so login keeps working.

Quick start (local):
    pip install -r requirements.txt
    python manage.py migrate && python manage.py runserver

Host deployment: see deploy/README-fa.md (cPanel + VPS guides).
"""

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
# the frontend folder sits next to backend/
FRONTEND_DIR = BASE_DIR.parent / "project"


# ---------------------------------------------------------------
# tiny .env loader — reads KEY=VALUE lines into os.environ
# (existing environment variables always win over the file)
# ---------------------------------------------------------------
def _load_env_file(path):
    try:
        with open(path, "r", encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, _, value = line.partition("=")
                key, value = key.strip(), value.strip().strip('"').strip("'")
                if key and key not in os.environ:
                    os.environ[key] = value
    except OSError:
        pass


_load_env_file(BASE_DIR / ".env")


def env(key, default=""):
    return os.environ.get(key, default)


def env_bool(key, default=False):
    return env(key, "1" if default else "").strip().lower() in ("1", "true", "yes", "on")


# ---------------------------------------------------------------
# core — set DJANGO_SECRET_KEY and DJANGO_ALLOWED_HOSTS in .env!
# ---------------------------------------------------------------
SECRET_KEY = env("DJANGO_SECRET_KEY", "sabzlearn-demo-key-change-me-in-production")
DEBUG = env_bool("DJANGO_DEBUG", False)  # production default; set DJANGO_DEBUG=1 for development
ALLOWED_HOSTS = [h.strip() for h in env("DJANGO_ALLOWED_HOSTS", "*").split(",") if h.strip()]
# needed when the site is served behind https (cPanel/VPS): add e.g. https://example.com
CSRF_TRUSTED_ORIGINS = [o.strip() for o in env("DJANGO_CSRF_TRUSTED_ORIGINS", "").split(",") if o.strip()]

# CORS allowlist for the JSON API (api/middleware.py). Empty = dev mode
# (any origin reflected — safe because /api/ auth is a header token, not
# cookies). In production set your site origin(s), e.g.
#   CORS_ALLOW_ORIGINS=https://sabzlearn.example.com
CORS_ALLOW_ORIGINS = [o.strip() for o in env("CORS_ALLOW_ORIGINS", "").split(",") if o.strip()]

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "api",
]

MIDDLEWARE = [
    "api.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    # WhiteNoise — serves /static/ without nginx and even without collectstatic
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "backend.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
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

WSGI_APPLICATION = "backend.wsgi.application"

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": Path(env("DJANGO_DB_PATH", str(BASE_DIR / "db.sqlite3"))),
    }
}

AUTH_PASSWORD_VALIDATORS = []  # the API enforces its own (min 6 chars)

LANGUAGE_CODE = "fa"
TIME_ZONE = "Asia/Tehran"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

# WhiteNoise: compressed, no manifest (nothing breaks if collectstatic
# was not run), and files are also served straight from app static dirs.
WHITENOISE_USE_FINDERS = True
WHITENOISE_AUTOREFRESH = DEBUG
WHITENOISE_STORAGE = "whitenoise.storage.CompressedStaticFilesStorage"

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

AUTH_USER_MODEL = "api.User"

# ---------------------------------------------------------------
# HTTPS hardening — enabled only when DJANGO_SECURE_SSL_REDIRECT=1
# (leave it off while the host serves plain http, otherwise the
# session cookie would be sent nowhere and login would break)
# ---------------------------------------------------------------
SECURE_SSL_REDIRECT = env_bool("DJANGO_SECURE_SSL_REDIRECT", False)
if SECURE_SSL_REDIRECT:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SECURE_HSTS_SECONDS = 31536000
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True

# ---------------------------------------------------------------
# app behaviour
# ---------------------------------------------------------------

# when True, the OTP code is returned by the API and shown on screen.
# There is no SMS gateway in this project — keep True unless you wire
# your own SMS provider into api.views.auth_request_code.
DEMO_OTP = env_bool("DEMO_OTP", True)

# OTP lifetime / limits (mirrors the front-end rules)
OTP_TTL_SECONDS = int(env("OTP_TTL_SECONDS", "120") or "120")
OTP_MAX_TRIES = int(env("OTP_MAX_TRIES", "5") or "5")

# ---------------------------------------------------------------
# rate limiting + admin sessions live in the cache. On cPanel CGI every
# request is a fresh process, so LocMem (per-process) would break both:
# use the DB-backed cache (table created by `manage.py createcachetable`)
# — works for CGI and multi-worker VPS alike.
# ---------------------------------------------------------------
CACHES = {"default": {
    "BACKEND": "django.core.cache.backends.db.DatabaseCache",
    "LOCATION": "django_cache",
    "OPTIONS": {"MAX_ENTRIES": 50000},
}}
THROTTLE_DISABLED = DEBUG and env_bool("THROTTLE_DISABLED", False)

# ---------------------------------------------------------------
# payments — gateway adapter (api/payments.py).
# "sandbox" = built-in simulator, clearly labelled, never pretends to
# be a real charge. To go live: implement the adapter for your
# provider (e.g. zarinpal) and set PAYMENT_GATEWAY + its env vars.
# ---------------------------------------------------------------
PAYMENT_GATEWAY = env("PAYMENT_GATEWAY", "sandbox").strip().lower()

# ---------------------------------------------------------------
# email notifications — OFF by default (shared hosts have no SMTP
# configured). Set EMAIL_NOTIFICATIONS=1 and fill SMTP_* in .env to
# enable purchase receipts, ticket replies and contact notifications.
# Without SMTP the console backend just logs the message.
# ---------------------------------------------------------------
EMAIL_NOTIFICATIONS = env_bool("EMAIL_NOTIFICATIONS", False)
if env_bool("EMAIL_CONSOLE_BACKEND", True) and not env("EMAIL_HOST", ""):
    EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"
else:
    EMAIL_BACKEND = "django.core.mail.backends.smtp.EmailBackend"
    EMAIL_HOST = env("EMAIL_HOST", "")
    EMAIL_PORT = int(env("EMAIL_PORT", "587") or "587")
    EMAIL_HOST_USER = env("EMAIL_HOST_USER", "")
    EMAIL_HOST_PASSWORD = env("EMAIL_HOST_PASSWORD", "")
    EMAIL_USE_TLS = env_bool("EMAIL_USE_TLS", True)
DEFAULT_FROM_EMAIL = env("DEFAULT_FROM_EMAIL", "no-reply@sabzlearn.local")
ADMIN_EMAIL = env("ADMIN_EMAIL", "")

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": env("DJANGO_LOG_LEVEL", "INFO")},
}
