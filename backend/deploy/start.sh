#!/usr/bin/env bash
# -----------------------------------------------------------
# SabzLearn — one-command deploy (VPS / any Linux box)
#   chmod +x deploy/start.sh && ./deploy/start.sh
# For cPanel shared hosting see deploy/README-fa.md instead.
# -----------------------------------------------------------
set -e
cd "$(dirname "$0")/.."          # -> backend/

if [ ! -f .env ]; then
  cp .env.example .env
  echo "[1/6] .env created from .env.example — EDIT YOUR SECRET_KEY: nano .env"
fi
echo "[1/6] virtualenv"
[ -d venv ] || python3 -m venv venv
. venv/bin/activate

echo "[2/6] pip install"
pip install -q -r requirements.txt

echo "[3/6] migrate"
python manage.py migrate --noinput

echo "[4/6] collectstatic"
python manage.py collectstatic --noinput

echo "[5/6] seed catalog (idempotent)"
python manage.py seed_catalog

echo "[6/6] gunicorn on ${GUNICORN_BIND:-127.0.0.1:8000}"
exec gunicorn -c deploy/gunicorn.conf.py
