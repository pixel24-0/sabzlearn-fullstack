"""Very small cache-backed rate limiter (per-process, LocMemCache).

Scope keys are `<scope>:<bucket>`; each hit increments a counter inside a
fixed window. When the limit is exceeded the view returns 429 with a
Persian message instead of executing.

This is deliberately dependency-free: Django's cache framework with the
default LocMemCache is enough for a single-process cPanel deployment. For a
multi-worker VPS set a shared backend (e.g. Redis) via CACHE_URL — the
limiter code does not change.
"""
import time

from django.core.cache import cache
from django.http import JsonResponse
from django.conf import settings


def hit(scope, bucket, limit, window):
    """Register one hit; return (allowed, retry_after_seconds, remaining)."""
    key = f"rl:{scope}:{bucket}"
    now = int(time.time())
    # cache.add is atomic — only the first writer creates the bucket
    created = cache.add(key, {"n": 0, "t0": now}, timeout=window)
    data = cache.get(key)
    if created or data is None:
        data = {"n": 0, "t0": now}
    data["n"] += 1
    retry = max(1, data["t0"] + window - now)
    cache.set(key, data, timeout=retry)
    allowed = data["n"] <= limit
    return allowed, retry, max(0, limit - data["n"])


def too_many(retry):
    return JsonResponse(
        {"ok": False, "data": None, "message": None,
         "error": f"درخواست‌های شما زیاد است؛ {retry} ثانیه دیگر دوباره تلاش کنید."},
        status=429,
    )


def limit(scope, limit_, window, bucket_fn):
    """Decorator factory: throttle a view by an arbitrary bucket key."""
    def deco(fn):
        def wrapped(request, *args, **kwargs):
            allowed, retry, _ = hit(scope, bucket_fn(request), limit_, window)
            if not allowed and not getattr(settings, "THROTTLE_DISABLED", False):
                return too_many(retry)
            return fn(request, *args, **kwargs)
        return wrapped
    return deco


def client_ip(request):
    xff = request.META.get("HTTP_X_FORWARDED_FOR", "")
    return (xff.split(",")[0].strip() or request.META.get("REMOTE_ADDR", "anon"))
