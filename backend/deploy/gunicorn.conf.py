# Gunicorn config — `gunicorn -c deploy/gunicorn.conf.py` from backend/
# Every value can be overridden via environment variables in .env / panel.
import os

_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # backend/

bind = os.environ.get("GUNICORN_BIND", "127.0.0.1:8000")
workers = int(os.environ.get("GUNICORN_WORKERS", "3"))
threads = int(os.environ.get("GUNICORN_THREADS", "2"))
timeout = int(os.environ.get("GUNICORN_TIMEOUT", "120"))
accesslog = "-"   # stdout (host panels usually capture it)
errorlog = "-"
chdir = _dir
wsgi_app = "backend.wsgi:application"
