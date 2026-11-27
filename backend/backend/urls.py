"""Root URLs — the Django server serves BOTH the API and the static frontend."""
from django.contrib import admin
from django.urls import include, path, re_path
from django.views.static import serve as static_serve

from backend.settings import FRONTEND_DIR
from api.views import frontend_page, frontend_404

handler404 = "api.views.frontend_404"

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include("api.urls")),
    # static frontend (the pages and their css/js/assets)
    path("", frontend_page),
    re_path(r"^(?P<page>index|courses|course|cart|login|account|teacher|articles|article|about|contact|faq|rules|teachers|admin|404)\.html$", frontend_page),
    re_path(r"^robots\.txt$", frontend_page),
    re_path(r"^(?P<path>css/.+|js/.+|assets/.+)$", static_serve, {"document_root": str(FRONTEND_DIR)}),
    # catch-all: unknown .html routes get the site's own 404 page
    re_path(r"^(?P<page>.+)$", frontend_page),
]
