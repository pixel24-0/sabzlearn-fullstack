<div align="center">

# 🎓 SabzLearn Clone — Full-Stack E-Learning Platform

**A complete online-course platform: Django 5 JSON API + vanilla-JS RTL storefront, with auth, cart, orders, wallet, tickets and a full admin console.**

![CI](https://github.com/pixel24-0/sabzlearn-fullstack/actions/workflows/ci.yml/badge.svg)
![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?logo=python&logoColor=white)
![Django](https://img.shields.io/badge/Django-5.2-092E20?logo=django&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-Vanilla%20ES6-F7DF1E?logo=javascript&logoColor=black)
![Tests](https://img.shields.io/badge/tests-94%20passing-16a34a)
![License](https://img.shields.io/badge/license-MIT-blue)

[Features](#-features) · [Screenshots](#-screenshots) · [Architecture](#-architecture) · [Quick start](#-quick-start) · [Demo accounts](#-demo-accounts) · [API](#-api-overview) · [Deployment](#-deployment)

📄 مستندات فارسی: [README-fa.md](README-fa.md)

</div>

---

## ✨ Features

**Storefront & learning experience**
- 21 seeded courses across 10 categories and 10 teachers, with ratings, pricing, timed discounts and search/filter/sort
- Course pages with curriculum, moderated Q&A and comments (admin-approved), likes, teacher profiles
- Full RTL Persian UI, dark mode, responsive layout — built with vanilla ES6 modules, zero frameworks

**Accounts & commerce**
- OTP (SMS-code) login/registration **and** email+password flow, password reset
- Bearer-token sessions — max 5 concurrent devices, oldest auto-revoked
- Cart with timed-discount coupon engine (`SABZ50`), checkout with sandbox payment-gateway adapter
- Automatic license issuing after successful (or free) enrollment — licenses are downloadable in the dashboard
- Wallet with top-up + transaction ledger; tickets (support) with replies, reopen/close; contact form

**Admin console** (hidden URL + dedicated admin auth, HttpOnly cookie session)
- Live stats dashboard (revenue, users, courses, tickets)
- Users, orders (mark paid / cancel), tickets, coupons, courses, comment moderation, messages
- Site settings editor (name, logo, theme colors, banners), file uploads, API status, activity log

**Backend engineering**
- Hand-written JSON API (60+ endpoints) on Django 5.2 — no DRF, fully explicit
- Custom `AbstractBaseUser` model (phone or email identity), JSONField settings
- DB-backed rate limiting middleware, CORS allowlist middleware, admin activity log
- WhiteNoise static serving, `.env`-driven configuration, SMTP email adapter (receipts / ticket replies)
- Sandbox payment gateway behind an adapter interface — swap in ZarinPal/others without touching views
- **94 Django tests** covering the whole API surface

## 📸 Screenshots

| Home | Courses |
| --- | --- |
| ![Home](docs/screenshots/home.png) | ![Courses](docs/screenshots/courses.png) |

| Course page | User dashboard |
| --- | --- |
| ![Course](docs/screenshots/course-detail.png) | ![Dashboard](docs/screenshots/dashboard.png) |

| Login / OTP | Admin console |
| --- | --- |
| ![Login](docs/screenshots/login.png) | ![Admin](docs/screenshots/admin.png) |

## 🏗 Architecture

```mermaid
flowchart LR
    subgraph Browser ["Browser — vanilla ES6, RTL"]
        UI["15 HTML pages<br/>CSS + JS modules"]
    end
    subgraph Django ["Django 5.2 (gunicorn / Passenger)"]
        V["api/views — JSON API (60+ endpoints)<br/>+ static page serving"]
        M["middleware — CORS · rate limit · admin log"]
        W["WhiteNoise — static files"]
        P["payments adapter (sandbox → real gateway)"]
        E["emailer (SMTP adapter)"]
    end
    subgraph Data ["Data"]
        DB[("SQLite")]
        C[("DB cache — throttle counters")]
    end
    UI -->|fetch /api/*| V
    V --> DB
    V --> C
    V --> P
    V --> E
    W --> UI
```

```
sabzlearn-fullstack/
├── backend/                 # Django project
│   ├── api/                 # models, views (JSON API), middleware, throttle, payments, emailer
│   │   ├── migrations/      # 6 migration files
│   │   ├── catalog.json     # seed data: teachers, categories, courses, coupons
│   │   └── management/commands/seed_catalog.py
│   ├── backend/             # settings (env-driven), urls, wsgi
│   ├── deploy/              # cPanel Passenger + nginx/gunicorn recipes, start.sh
│   ├── docs/API.md          # full API reference (Persian)
│   ├── test_api.py          # 94 tests
│   ├── manage.py
│   └── requirements.txt     # Django, whitenoise, gunicorn — nothing else
├── project/                 # storefront (15 pages, RTL, dark mode)
│   ├── js/                  # 14 ES6 modules — api, auth, cart, dashboard, admin…
│   ├── css/                 # base, pages, dashboard, admin, auth
│   └── assets/              # images, bootstrap RTL
└── docs/screenshots/        # the images above
```

## 🚀 Quick start

```bash
git clone https://github.com/pixel24-0/sabzlearn-fullstack.git
cd sabzlearn-fullstack/backend

python -m venv venv && source venv/bin/activate   # Windows: venv\Scripts\activate
pip install -r requirements.txt

cp .env.example .env            # defaults work for local dev (DEMO_OTP=1)
python manage.py migrate
python manage.py seed_catalog   # 21 courses, teachers, coupon SABZ50, demo accounts
python manage.py runserver
```

Open <http://127.0.0.1:8000> — the storefront is served by Django itself.
With `DEMO_OTP=1` the login code is shown on screen (no SMS gateway in this demo).

## 🔑 Demo accounts

| Role | Where | Identity | Password |
| --- | --- | --- | --- |
| Site admin (admin console) | hidden admin page (see `project/53c240*.html`) | `PIXEL` | `ranch.240F` |
| Django admin | `/admin/` | `09120000000` | `admin123` |
| Demo customer | login page | `demo@sabzlearn.ir` | `demo1234` |

> Demo credentials are created by `seed_catalog` — **change them before any real deployment.**

## 📡 API overview

Full reference: [`backend/docs/API.md`](backend/docs/API.md) — every endpoint, request/response shape and status code (in Persian).

| Area | Endpoints |
| --- | --- |
| Public | `ping` · `catalog` · `site-settings` · `contact` · course comments (GET) |
| Auth | `auth/request-code` · `auth/verify` · `auth/login` · `auth/reset-password` · `auth/logout` |
| Profile | `me` · `me/password` · `me/notify` |
| Commerce | `cart` (+`clear`, `coupon`) · `orders` (+`cancel`) · `enroll-free` · `licenses` · `wallet` (+`topup`) |
| Payments | `payments` · `payments/{code}` · `callback` · `cancel` — sandbox adapter |
| Support | `tickets` (+`reply`, `close`, `reopen`, `delete`) · `questions` · `likes` |
| Admin | `admin/stats · users · orders · tickets · coupons · courses · comments · messages · settings · upload · api-status · log` + `admin-auth/*` |

## ✅ Testing

```bash
python backend/manage.py test     # 94 tests — auth, cart, orders, licenses,
                                  # wallet, tickets, comments, admin, throttling
```

CI runs the suite on Python 3.11 and 3.12 for every push and PR
([`.github/workflows/ci.yml`](.github/workflows/ci.yml)).

## 📦 Deployment

Battle-tested recipes for Iranian shared hosting and VPS (in Persian):
[`backend/deploy/README-fa.md`](backend/deploy/README-fa.md)

- **cPanel + Passenger** — upload, create the Python app, done (5 minutes)
- **VPS** — systemd-free `deploy/start.sh`, or nginx + gunicorn configs
- HTTPS hardening, CSRF trusted origins, CORS allowlist via `.env`

## 🗺 Roadmap

- [ ] Real SMS gateway integration (OTP adapter is already isolated)
- [ ] ZarinPal payment adapter (the adapter interface is ready)
- [ ] Video-player progress tracking per lesson
- [ ] DRF migration + OpenAPI schema
- [ ] Dockerfile + docker-compose (nginx / postgres)

## 📄 License

[MIT](LICENSE) — free to use, learn from and build upon.

---

<div align="center">

**pixel24-0** — Full-Stack Developer (Python · Django · JavaScript)

[![Email](https://img.shields.io/badge/email-syx4000.s%40gmail.com-EA4335?logo=gmail&logoColor=white)](mailto:syx4000.s@gmail.com)
[![GitHub](https://img.shields.io/badge/GitHub-pixel24--0-181717?logo=github&logoColor=white)](https://github.com/pixel24-0)

</div>
