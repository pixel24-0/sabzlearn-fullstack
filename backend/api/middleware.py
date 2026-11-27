"""CORS middleware for the JSON API.

Behaviour is driven by settings.CORS_ALLOW_ORIGINS (env CORS_ALLOW_ORIGINS,
comma separated):

- **empty (default)** — legacy development mode: any origin is reflected so
  the static frontend also works from `python -m http.server` or file://.
  Fine because API auth is a bearer *token in a header* (never cookies), so
  a malicious page cannot ride a session.
- **list set (production)** — only the listed origins are reflected; other
  origins get no Access-Control-Allow-Origin header at all.

Auth on /api/ is header-token based, so no endpoint needs
`Access-Control-Allow-Credentials`; the header is not emitted (this also
fixes the spec violation of reflecting `*`-like origins with credentials).
"""


def _allowed_origins():
    from django.conf import settings

    raw = getattr(settings, "CORS_ALLOW_ORIGINS", []) or []
    return {str(o).strip().rstrip("/") for o in raw if str(o).strip()}


class CorsMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        origin = request.META.get("HTTP_ORIGIN", "")
        # CORS headers are only meaningful on actual cross-origin requests;
        # same-origin requests (no Origin header) stay untouched.
        if not origin:
            return self.get_response(request)
        allowed = self._origin_allowed(origin)
        if request.method == "OPTIONS" and request.path.startswith("/api/"):
            response = _preflight(origin if allowed else "")
        else:
            response = self.get_response(request)
            if request.path.startswith("/api/") and allowed:
                response["Access-Control-Allow-Origin"] = origin
                response["Access-Control-Allow-Headers"] = ALLOWED_HEADERS
                response["Access-Control-Allow-Methods"] = ALLOWED_METHODS
                response["Vary"] = "Origin"
        return response

    @staticmethod
    def _origin_allowed(origin):
        """Same-origin requests carry no Origin header → always allowed.
        Cross-origin: allowed when no allowlist is configured (dev) or the
        origin is on it."""
        if not origin:
            return True
        allow = _allowed_origins()
        if not allow:
            return True
        return origin.rstrip("/") in allow


ALLOWED_HEADERS = "Content-Type, Authorization"
ALLOWED_METHODS = "GET, POST, PUT, PATCH, DELETE, OPTIONS"


def _preflight(origin):
    from django.http import HttpResponse

    response = HttpResponse(status=204)
    if origin:
        response["Access-Control-Allow-Origin"] = origin
        response["Access-Control-Allow-Headers"] = ALLOWED_HEADERS
        response["Access-Control-Allow-Methods"] = ALLOWED_METHODS
        response["Access-Control-Max-Age"] = "86400"
    response["Vary"] = "Origin"
    return response
