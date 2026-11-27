# cPanel «Setup Python App» entry point.
# In the panel set:  Application root = backend   |  Startup file = passenger_wsgi.py
import os
import sys

BASE = os.path.dirname(os.path.abspath(__file__))
os.chdir(BASE)
if BASE not in sys.path:
    sys.path.insert(0, BASE)

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "backend.settings")

from django.core.wsgi import get_wsgi_application

application = get_wsgi_application()
