"""All JSON API views + static frontend serving.

Every response is JSON: {"ok": true, ...data} or {"ok": false, "error": "...",
"errors": {field: message}}.  Auth uses an ApiToken in the Authorization
header ("Authorization: Token <key>").
"""

import json
import re
import secrets
import time
import urllib.parse
import urllib.request
from datetime import timedelta
from pathlib import Path

from django.conf import settings
from django.core.cache import cache
from django.db import connection, transaction
from django.db.models import Q
from django.http import FileResponse, JsonResponse
from django.shortcuts import render
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods

from .models import (AdminLog, ApiToken, CartItem, CartMeta, Category, Comment,
                     ContactMsg, Course, Coupon, CourseLike, License,
                     NotifyRequest, Order, OrderItem, Otp, Payment, Question,
                     Teacher, Ticket, TicketMessage, User, WalletTx)
from .payments import get_gateway
from .throttle import client_ip, hit as throttle_hit, too_many as throttle_too_many

PHONE_RE = re.compile(r"^09\d{9}$")
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")

DEPT_VALUES = {"tech", "edu", "fin", "other"}
PRIO_VALUES = {"low", "mid", "high"}


# =====================================================================
# helpers
# =====================================================================
def _rl(request, scope, limit_, window, bucket=None):
    """Inline rate-limit check — returns a 429 response or None."""
    allowed, retry, _ = throttle_hit(scope, bucket or client_ip(request), limit_, window)
    if not allowed and not getattr(settings, "THROTTLE_DISABLED", False):
        return throttle_too_many(retry)
    return None


def ok(data=None, status=200):
    payload = {"ok": True}
    if data:
        payload.update(data)
    return JsonResponse(payload, status=status)


def fail(error, status=400, errors=None):
    payload = {"ok": False, "error": error}
    if errors:
        payload["errors"] = errors
    return JsonResponse(payload, status=status)


def read_body(request):
    try:
        body = json.loads(request.body.decode("utf-8") or "{}")
        return body if isinstance(body, dict) else {}
    except (ValueError, UnicodeDecodeError):
        return {}


def normalize_phone(v):
    """Same normalization as the front-end (App.normalizePhone)."""
    import unicodedata

    if not v:
        return ""
    # Persian/Arabic digits -> latin
    fa = "۰۱۲۳۴۵۶۷۸۹"
    ar = "٠١٢٣٤٥٦٧٨٩"
    s = "".join(str(fa.index(ch)) if ch in fa else str(ar.index(ch)) if ch in ar else ch
                for ch in str(v))
    s = unicodedata.normalize("NFKC", s)
    digits = re.sub(r"\D", "", s)
    if digits.startswith("0098") and len(digits) == 14:
        digits = digits[4:]
    elif digits.startswith("98") and len(digits) == 12:
        digits = digits[2:]
    if len(digits) == 10 and digits.startswith("9"):
        digits = "0" + digits
    return digits if PHONE_RE.match(digits) else ""


def normalize_identity(v):
    """Returns ("phone", 09…) / ("email", …) / None."""
    s = str(v or "").strip()
    if EMAIL_RE.match(s):
        return ("email", s.lower())
    p = normalize_phone(s)
    if p:
        return ("phone", p)
    return None


def bearer_user(request):
    header = request.META.get("HTTP_AUTHORIZATION", "")
    m = re.match(r"^Token\s+(\S+)$", header, re.I)
    if not m:
        return None
    token = ApiToken.objects.filter(key=m.group(1)).select_related("user").first()
    if not token:
        return None
    if not token.user.is_active:  # banned user → every token is dead
        return None
    return token.user


def api_login(view):
    """Decorator: requires a valid token; sets request.api_user."""

    @csrf_exempt
    @require_http_methods(["GET", "POST", "PATCH", "PUT", "DELETE"])
    def wrapped(request, *args, **kwargs):
        user = bearer_user(request)
        if not user:
            return fail("برای این عملیات باید وارد حساب شوید.", 401)
        request.api_user = user
        return view(request, *args, **kwargs)

    wrapped.__name__ = view.__name__
    return wrapped


def ms(dt):
    """datetime -> epoch ms (the front-end stores ms timestamps)."""
    if dt is None:
        return None
    return int(dt.timestamp() * 1000)


def gen_code(existing_qs, prefix):
    for _ in range(50):
        code = prefix + str(secrets.randbelow(90000) + 10000)
        if not existing_qs.filter(code=code).exists():
            return code
    return prefix + str(int(time.time()))


def owned_course_ids(user):
    """Courses the user actually owns — only *paid* orders count.  A
    pending (awaiting payment) or canceled order must not mark a course
    as owned, otherwise the user could neither re-buy it nor see the
    buy button while the payment is still open."""
    return set(OrderItem.objects.filter(order__user=user, order__status=Order.STATUS_PAID)
               .values_list("course_id", flat=True))


def pending_course_ids(user):
    """Courses inside the user's *pending* orders — not owned yet, but a
    second simultaneous purchase of them must be blocked (double-pay)."""
    return set(OrderItem.objects.filter(order__user=user, order__status=Order.STATUS_PENDING)
               .values_list("course_id", flat=True))


def item_snapshot(course):
    return {
        "id": course.id, "title": course.title, "cover": course.cover,
        "teacher": course.teacher.name, "avatar": course.teacher.avatar,
        "price": course.price, "priceNum": course.price_num,
        "oldPriceNum": course.old_price_num, "off": course.off, "free": course.free,
    }


def user_json(user):
    # the custom User has no date_joined — fall back to last_login/now
    since = user.since or ms(user.last_login) or int(time.time() * 1000)
    return {
        "phone": user.phone,
        "name": user.name,
        "email": user.email or "",
        "bio": user.bio or "",
        "avatarColor": user.avatar_color,
        "provider": user.provider,
        "since": since,
        "settings": user.settings or {"deals": True, "sms": True},
        "hasPassword": user.has_usable_password(),
        "isStaff": bool(user.is_staff),
        "isActive": bool(user.is_active),
    }


def order_json(order):
    return {
        "code": order.code,
        "at": ms(order.created_at),
        "total": order.total,
        "discount": order.discount,
        "status": order.status,
        "items": [order_item_json(it) for it in order.items.all()],
    }


def order_item_json(it):
    return {
        "id": it.course_slug, "title": it.title, "cover": it.cover,
        "teacher": it.teacher, "avatar": it.avatar, "price": it.price,
        "priceNum": it.price_num, "oldPriceNum": it.old_price_num,
        "off": it.off, "free": it.free,
    }


def license_json(lic):
    return {
        "id": lic.code, "course": lic.course_slug, "title": lic.title,
        "cover": lic.cover, "status": lic.status, "at": ms(lic.created_at),
    }


def ticket_json(t):
    return {
        "id": t.code, "subject": t.subject, "dept": t.dept, "prio": t.prio,
        "course": t.course_slug or "", "status": t.status, "at": ms(t.created_at),
        "messages": [
            {"at": ms(m.created_at), "text": m.text} for m in t.messages.all()
        ],
    }


def question_json(q):
    return {
        "id": q.code, "course": q.course_slug or "", "title": q.title,
        "text": q.text, "at": ms(q.created_at),
    }


def cart_items(user):
    return [item_snapshot(ci.course) for ci in CartItem.objects.filter(user=user).select_related("course", "course__teacher")]


def cart_coupon(user):
    meta = CartMeta.objects.filter(user=user).select_related("coupon").first()
    if meta and meta.coupon and meta.coupon.active:
        return {"code": meta.coupon.code, "percent": meta.coupon.percent}
    return None


# =====================================================================
# basic endpoints
# =====================================================================
@csrf_exempt
def ping(request):
    return ok({"version": "1.0", "demo_otp": settings.DEMO_OTP,
               "otpMode": _load_site_settings().get("otpMode", "sandbox"),
               "time": ms(timezone.now())})


@csrf_exempt
@require_http_methods(["POST"])
def contact(request):
    """Public contact / teach-request form (no login needed)."""
    limited = _rl(request, "contact", 5, 3600)
    if limited:
        return limited
    body = read_body(request)
    name = str(body.get("name", "")).strip()
    email = str(body.get("email", "")).strip().lower()
    kind = str(body.get("kind", "support")).strip()
    subject = str(body.get("subject", "")).strip()
    message = str(body.get("message", "")).strip()

    errors = {}
    if len(name) < 3:
        errors["name"] = "نام و نام خانوادگی را کامل وارد کنید."
    if not EMAIL_RE.match(email):
        errors["email"] = "ایمیل معتبر وارد کنید."
    if not subject:
        subject = "پیام جدید"
    elif len(subject) > 120:
        errors["subject"] = "موضوع پیام خیلی طولانی است."
    if len(message) < 10:
        errors["message"] = "متن پیام باید حداقل ۱۰ کاراکتر باشد."
    elif len(message) > 2000:
        errors["message"] = "متن پیام حداکثر ۲۰۰۰ کاراکتر است."
    if errors:
        return fail("اطلاعات فرم کامل نیست.", 400, errors)

    from .models import ContactMsg

    ContactMsg.objects.create(
        name=name, email=email, subject=subject, message=message,
        kind=kind if kind in ("support", "teach", "other") else ContactMsg.KIND_SUPPORT,
    )
    from . import emailer
    emailer.contact_notification(name, subject, message)
    return ok({"message": "پیام شما ثبت شد؛ حداکثر تا ۲۴ ساعت پاسخ می‌دهیم."}, 201)


# =====================================================================
# site settings + timed sales + uploads (JSON sidecars — no migration)
# =====================================================================
_APP_ROOT = Path(__file__).resolve().parents[2]
_SETTINGS_PATH = _APP_ROOT / "site_settings.json"
_SALES_PATH = _APP_ROOT / "course_sales.json"

SITE_SETTINGS_DEFAULTS = {
    "siteName": "سبزلرن", "tagline": "آموزش برنامه نویسی",
    "logo": "", "accent": "#1eb35b", "accentDark": "#17994e", "accentSoft": "#e8f7ee",
    "heroTitle": "", "heroDesc": "", "heroBtn": "",
    "bannerOn": True,
    "bannerTgTitle": "بروزترین نکات آموزشی", "bannerTgSub": "درکانال تلگرام سبزلرن",
    "bannerIgTitle": "تخفیف‌های روزانه در", "bannerIgSub": "صفحه‌اینستاگرام‌سبزلرن",
    "footerText": "", "social": {"instagram": "", "telegram": "", "youtube": ""},
    "contactPhone": "", "contactEmail": "",
    "otpMode": "sandbox", "gatewayProvider": "", "gatewayKey": "",
}


def _load_site_settings():
    d = json.loads(json.dumps(SITE_SETTINGS_DEFAULTS))  # deep copy
    try:
        raw = json.loads(_SETTINGS_PATH.read_text(encoding="utf-8"))
        if isinstance(raw, dict):
            d.update({k: v for k, v in raw.items() if k in SITE_SETTINGS_DEFAULTS})
    except Exception:
        pass
    d["social"] = {k: str((d.get("social") or {}).get(k) or "")[:200]
                   for k in ("instagram", "telegram", "youtube")}
    return d


def _save_site_settings(d):
    tmp = _SETTINGS_PATH.with_suffix(".tmp")
    tmp.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(_SETTINGS_PATH)


def _load_sales():
    try:
        raw = json.loads(_SALES_PATH.read_text(encoding="utf-8"))
        return {str(k): int(v) for k, v in raw.items()} if isinstance(raw, dict) else {}
    except Exception:
        return {}


def _save_sales(d):
    tmp = _SALES_PATH.with_suffix(".tmp")
    tmp.write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")
    tmp.replace(_SALES_PATH)


def _uploads_dir():
    p = Path(__file__).resolve().parents[3] / "public_html" / "uploads"
    if not p.is_dir():
        p = _APP_ROOT / "uploads"
    p.mkdir(parents=True, exist_ok=True)
    return p


def catalog(request):
    from .models import Category, Teacher

    return ok({
        "teachers": {t.slug: _teacher_json(t) for t in Teacher.objects.all()},
        "cats": [_cat_json(c) for c in Category.objects.all()],
        "courses": [course_json(c) for c in Course.objects.all().select_related("teacher", "cat")],
    })


def _teacher_json(t):
    return {
        "slug": t.slug, "name": t.name, "avatar": t.avatar, "role": t.role,
        "bio": t.bio, "studentsNum": t.students_num,
    }


def _cat_json(c):
    return {"slug": c.slug, "name": c.name, "icon": c.icon, "mic": c.mic, "sub": c.sub or []}


def course_json(c):
    """Catalog/detail serializer; timed sales live in course_sales.json —
    an expired sale serves the regular price (off cleared) automatically."""
    sales = _load_sales()
    sale_until = int(sales.get(c.id) or 0)
    expired = bool(sale_until) and sale_until < ms(timezone.now())
    off = "" if expired else c.off
    old_price = "" if expired else c.old_price
    old_price_num = 0 if expired else c.old_price_num
    return {
        "id": c.id, "cover": c.cover, "title": c.title, "short": c.short, "desc": c.desc,
        "teacherSlug": c.teacher.slug, "teacher": c.teacher.name, "avatar": c.teacher.avatar,
        "rate": c.rate, "rateNum": c.rate_num, "level": c.level, "off": off,
        "price": c.price, "priceNum": c.price_num, "oldPrice": old_price,
        "oldPriceNum": old_price_num, "students": c.students, "studentsNum": c.students_num,
        "cat": c.cat.slug, "topic": c.topic, "isNew": c.is_new, "free": c.free,
        "hours": c.hours, "chapters": c.chapters, "videos": c.videos,
        "status": c.status, "updated": c.updated, "likes": c.likes,
        "saleUntil": sale_until or None,
        "learn": c.learn or [], "reqs": c.reqs or [], "sessions": c.sessions or [],
    }


# =====================================================================
# auth: request-code / verify / login-password / reset-password / logout
# =====================================================================
@csrf_exempt
@require_http_methods(["POST"])
def auth_request_code(request):
    ip_limited = _rl(request, "otp-req-ip", 20, 60)
    if ip_limited:
        return ip_limited
    body = read_body(request)
    purpose = body.get("purpose") or Otp.PURPOSE_LOGIN
    ident = normalize_identity(body.get("identity", ""))
    if not ident:
        return fail("شماره موبایل یا ایمیل معتبر نیست.", errors={"identity": "شماره موبایل یا ایمیل معتبر نیست. (مثال: ۰۹۱۲۳۴۵۶۷۸۹)"})
    kind, value = ident
    id_limited = _rl(request, "otp-req-id", 5, 60, bucket=kind + ":" + value)
    if id_limited:
        return id_limited

    user = User.objects.filter(**{kind: value}).first()
    if purpose == Otp.PURPOSE_REGISTER:
        if kind != "email":
            return fail("ثبت‌نام فقط با ایمیل انجام می‌شود؛ لطفاً ایمیل یا جیمیل خود را وارد کنید.",
                        errors={"identity": "ثبت‌نام فقط با ایمیل انجام می‌شود؛ لطفاً ایمیل یا جیمیل خود را وارد کنید."})
        if user:
            return fail("این ایمیل قبلاً ثبت‌نام کرده است؛ وارد شوید.", errors={"email": "این ایمیل قبلاً ثبت‌نام کرده است؛ وارد شوید."})
    elif not user:
        return fail("حسابی با این مشخصات پیدا نشد؛ ثبت‌نام را تکمیل کنید.",
                    errors={"identity": "حسابی با این مشخصات پیدا نشد؛ ثبت‌نام را تکمیل کنید.", "__notfound__": True})
    elif not user.is_active:
        return fail("این حساب کاربری مسدود شده است. با پشتیبانی تماس بگیرید.")

    code = f"{secrets.randbelow(90000) + 10000}"
    otp = Otp.objects.create(
        identity=value, purpose=purpose, code=code,
        expires_at=timezone.now() + timedelta(seconds=settings.OTP_TTL_SECONDS),
    )
    data = {"sent_to": value, "expires_in": settings.OTP_TTL_SECONDS}
    if user:
        data["name"] = user.name  # so the UI can greet the account before the OTP
    # OTP delivery mode (panel: وضعیت API → پیامک).  "gateway" tries a real
    # SMS provider; ANY failure (no key, provider error, timeout) falls back
    # to the sandbox code shown on screen so users are never locked out.
    st = _load_site_settings()
    delivered = False
    if (st.get("otpMode") == "gateway" and kind == "phone"
            and st.get("gatewayProvider") == "kavenegar" and st.get("gatewayKey")):
        try:
            q = urllib.parse.urlencode({
                "receptor": value,
                "message": "کد تایید سبزلرن: " + code,
            })
            r = urllib.request.urlopen(
                "https://api.kavenegar.com/v1/" + st["gatewayKey"] + "/sms/send.json?" + q,
                timeout=6)
            delivered = getattr(r, "status", 0) == 200
        except Exception:
            delivered = False
    data["sentVia"] = "sms" if delivered else (
        "sandbox-fallback" if st.get("otpMode") == "gateway" else "sandbox")
    if settings.DEMO_OTP and not delivered:
        data["dev_code"] = otp.code
    return ok(data)


@csrf_exempt
@require_http_methods(["POST"])
def auth_verify(request):
    body = read_body(request)
    ident = normalize_identity(body.get("identity", ""))
    if ident:
        v_limited = _rl(request, "otp-verify", 10, 60, bucket=ident[0] + ":" + ident[1])
        if v_limited:
            return v_limited
    purpose = body.get("purpose") or Otp.PURPOSE_LOGIN
    ident = normalize_identity(body.get("identity", ""))
    code = str(body.get("code") or "").strip()
    if not ident:
        return fail("مشخصات معتبر نیست.")
    kind, value = ident

    otp = Otp.objects.filter(identity=value, purpose=purpose).order_by("-created_at").first()
    if not otp or otp.code in ("", "0"):
        return fail("کدی برای این مشخصات ارسال نشده؛ دوباره تلاش کنید.")
    if timezone.now() > otp.expires_at:
        return fail("مهلت کد تمام شده است؛ کد جدید دریافت کنید.")
    if otp.tries >= settings.OTP_MAX_TRIES:
        otp.code = "0"
        otp.save(update_fields=["code"])
        return fail("تعداد تلاش‌ها بیش از حد مجاز بود؛ کد جدید دریافت کنید.")
    if code != otp.code:
        otp.tries += 1
        otp.save(update_fields=["tries"])
        left = settings.OTP_MAX_TRIES - otp.tries
        return fail("کد وارد شده صحیح نیست." + (f" ({left} تلاش باقی مانده)" if left > 0 else ""),
                    errors={"tries_left": max(0, left)})

    otp.code = "0"  # burn the code
    otp.tries = 0

    if purpose == Otp.PURPOSE_RESET:
        otp.reset_token = secrets.token_hex(16)
        otp.save()
        return ok({"reset_token": otp.reset_token})

    if purpose == Otp.PURPOSE_REGISTER:
        profile = body.get("profile") or {}
        name = str(profile.get("name") or "").strip()
        password = str(profile.get("pass") or "")
        if kind != "email":
            return fail("ثبت‌نام فقط با ایمیل انجام می‌شود؛ لطفاً ایمیل یا جیمیل خود را وارد کنید.",
                        errors={"identity": "ثبت‌نام فقط با ایمیل انجام می‌شود؛ لطفاً ایمیل یا جیمیل خود را وارد کنید."})
        if len(name) < 3:
            return fail("اطلاعات ناقص است.", errors={"name": "نام و نام خانوادگی را کامل وارد کنید."})
        if len(password) < 6:
            return fail("اطلاعات ناقص است.", errors={"pass": "رمز عبور باید حداقل ۶ کاراکتر باشد."})
        if User.objects.filter(email=value).exists():
            return fail("این ایمیل قبلاً ثبت‌نام کرده است؛ وارد شوید.")
        user = User.objects.create_user(
            phone=None, email=value, password=password,
            name=name, provider="email",
        )
        user.ensure_defaults()
        user.save()
    else:  # login
        user = User.objects.filter(**{kind: value}).first()
        if not user:
            return fail("حسابی با این مشخصات پیدا نشد.")
        if not user.is_active:
            return fail("این حساب کاربری مسدود شده است. با پشتیبانی تماس بگیرید.")

    otp.save()
    token = ApiToken.issue(user)
    return ok({"token": token.key, "user": user_json(user)})


@csrf_exempt
@require_http_methods(["POST"])
def auth_login_password(request):
    body = read_body(request)
    ident = normalize_identity(body.get("identity", ""))
    if ident:
        l_limited = _rl(request, "login-pw", 8, 60, bucket=ident[0] + ":" + ident[1])
        if l_limited:
            return l_limited
    ident = normalize_identity(body.get("identity", ""))
    password = str(body.get("password") or "")
    if not ident:
        return fail("شماره موبایل یا ایمیل معتبر نیست.")
    kind, value = ident
    user = User.objects.filter(**{kind: value}).first()
    if not user or not user.has_usable_password() or not user.check_password(password):
        return fail("رمز عبور اشتباه است.")
    if not user.is_active:
        return fail("این حساب کاربری مسدود شده است. با پشتیبانی تماس بگیرید.")
    token = ApiToken.issue(user)
    return ok({"token": token.key, "user": user_json(user)})


@csrf_exempt
@require_http_methods(["POST"])
def auth_reset_password(request):
    body = read_body(request)
    ident = normalize_identity(body.get("identity", ""))
    if ident:
        r_limited = _rl(request, "reset-pw", 8, 60, bucket=ident[0] + ":" + ident[1])
        if r_limited:
            return r_limited
    ident = normalize_identity(body.get("identity", ""))
    reset_token = str(body.get("reset_token") or "")
    password = str(body.get("password") or "")
    if not ident:
        return fail("مشخصات معتبر نیست.")
    kind, value = ident
    otp = Otp.objects.filter(identity=value, purpose=Otp.PURPOSE_RESET, reset_token=reset_token) \
                     .order_by("-created_at").first()
    if not otp or timezone.now() > otp.expires_at:
        return fail("اعتبارسنجی بازیابی رمز منقضی شده؛ دوباره تلاش کنید.")
    if len(password) < 6:
        return fail("رمز عبور باید حداقل ۶ کاراکتر باشد.")
    user = User.objects.filter(**{kind: value}).first()
    if not user:
        return fail("حسابی با این مشخصات پیدا نشد.")
    user.set_password(password)
    user.provider = user.provider or "phone"
    user.save(update_fields=["password", "provider"])
    otp.reset_token = ""
    otp.save(update_fields=["reset_token"])
    token = ApiToken.issue(user)
    return ok({"token": token.key, "user": user_json(user)})


@api_login
def auth_logout(request):
    """Log out only the session that made the request (other tabs keep theirs)."""
    m = re.match(r"^Token\s+(\S+)$", request.META.get("HTTP_AUTHORIZATION", ""), re.I)
    if m:
        ApiToken.objects.filter(key=m.group(1), user=request.api_user).delete()
    return ok()


# =====================================================================
# me (profile)
# =====================================================================
@api_login
def me(request):
    if request.method == "GET":
        return ok({"user": user_json(request.api_user)})

    if request.method in ("PATCH", "PUT"):
        body = read_body(request)
        user = request.api_user
        if "name" in body:
            name = str(body["name"]).strip()
            if len(name) < 3:
                return fail("نام حداقل باید ۳ حرف باشد.", errors={"name": "نام حداقل باید ۳ حرف باشد."})
            user.name = name
        if "email" in body:
            email = str(body["email"]).strip().lower()
            if email and not EMAIL_RE.match(email):
                return fail("فرمت ایمیل درست نیست.", errors={"email": "فرمت ایمیل درست نیست."})
            if email and User.objects.filter(email=email).exclude(pk=user.pk).exists():
                return fail("این ایمیل برای حساب دیگری ثبت شده است.", errors={"email": "این ایمیل برای حساب دیگری ثبت شده است."})
            user.email = email or None
        if "bio" in body:
            user.bio = str(body["bio"]).strip()[:80]
        if "avatarColor" in body:
            try:
                user.avatar_color = max(0, min(5, int(body["avatarColor"])))
            except (TypeError, ValueError):
                return fail("رنگ آواتار معتبر نیست.")
        if "settings" in body and isinstance(body["settings"], dict):
            st = user.settings or {}
            for k in ("deals", "sms"):
                if k in body["settings"]:
                    st[k] = bool(body["settings"][k])
            user.settings = st
        user.ensure_defaults()
        user.save()
        return ok({"user": user_json(user)})

    if request.method == "DELETE":
        request.api_user.delete()
        return ok()
    return fail("روش مجاز نیست.", 405)


@api_login
def me_password(request):
    body = read_body(request)
    user = request.api_user
    new = str(body.get("password") or "")
    if len(new) < 6:
        return fail("رمز عبور حداقل باید ۶ کاراکتر باشد.", errors={"pnew": "رمز عبور حداقل باید ۶ کاراکتر باشد."})
    if user.has_usable_password():
        current = str(body.get("current") or "")
        if not user.check_password(current):
            return fail("رمز عبور فعلی درست نیست.", errors={"pcur": "رمز عبور فعلی درست نیست."})
    user.set_password(new)
    user.save(update_fields=["password"])
    return ok()


@api_login
def me_notify(request):
    body = read_body(request)
    key = str(body.get("key") or "").strip()[:30]
    if not key:
        return fail("کلید اعلان نامعتبر است.")
    NotifyRequest.objects.get_or_create(user=request.api_user, key=key)
    return ok()


# =====================================================================
# cart + coupon
# =====================================================================
@api_login
def cart(request):
    if request.method == "GET":
        return ok({"items": cart_items(request.api_user), "coupon": cart_coupon(request.api_user)})

    if request.method == "POST":
        body = read_body(request)
        course = Course.objects.filter(id=str(body.get("course_id") or "")).first()
        if not course:
            return fail("دوره پیدا نشد.")
        if course.id in owned_course_ids(request.api_user):
            return fail("این دوره از قبل در حساب شما موجود است.")
        if course.id in pending_course_ids(request.api_user):
            return fail("این دوره در سفارش در انتظار پرداخت شما موجود است؛ از پنل کاربری آن سفارش را پرداخت یا لغو کنید.")
        CartItem.objects.get_or_create(user=request.api_user, course=course)
        return ok({"items": cart_items(request.api_user)})

    if request.method == "DELETE":
        body = read_body(request)
        course_id = str(body.get("course_id") or "")
        CartItem.objects.filter(user=request.api_user, course_id=course_id).delete()
        return ok({"items": cart_items(request.api_user)})
    return fail("روش مجاز نیست.", 405)


@api_login
def cart_clear(request):
    CartItem.objects.filter(user=request.api_user).delete()
    meta = CartMeta.objects.filter(user=request.api_user).first()
    if meta:
        meta.coupon = None
        meta.save(update_fields=["coupon"])
    return ok()


@api_login
def coupon(request):
    if request.method == "GET":
        return ok({"coupon": cart_coupon(request.api_user)})
    if request.method == "POST":
        body = read_body(request)
        code = str(body.get("code") or "").strip().upper()
        coup = Coupon.objects.filter(code=code, active=True).first()
        if not coup:
            return fail("این کد تخفیف معتبر نیست یا منقضی شده.")
        meta, _ = CartMeta.objects.get_or_create(user=request.api_user)
        meta.coupon = coup
        meta.save(update_fields=["coupon"])
        return ok({"coupon": {"code": coup.code, "percent": coup.percent}})
    if request.method == "DELETE":
        meta = CartMeta.objects.filter(user=request.api_user).first()
        if meta:
            meta.coupon = None
            meta.save(update_fields=["coupon"])
        return ok()
    return fail("روش مجاز نیست.", 405)


# =====================================================================
# orders (checkout) + free enrollment
# =====================================================================
def _create_order(user, items, discount=0, fulfill=True):
    """Create the order. `fulfill=False` = online payment pending: no
    licenses yet, they are issued when the payment is verified."""
    total = sum(it["priceNum"] for it in items) - discount
    order = Order.objects.create(
        code=gen_code(Order.objects.filter(user=user), "SBZ-"),
        user=user, total=max(0, total), discount=discount,
    )
    for it in items:
        course = Course.objects.filter(id=it["id"]).first()
        OrderItem.objects.create(
            order=order, course=course, course_slug=it["id"], title=it["title"],
            cover=it["cover"], teacher=it["teacher"], avatar=it["avatar"],
            price=it["price"], price_num=it["priceNum"], old_price_num=it["oldPriceNum"],
            off=it["off"], free=it["free"],
        )
        # every paid course gets a personal license key (free ones don't)
        if fulfill and it["priceNum"] > 0:
            _issue_license(user, it)
    return order


def _issue_license(user, item):
    lic, _ = License.objects.get_or_create(
        user=user, course_slug=item["id"],
        defaults={
            "course": Course.objects.filter(id=item["id"]).first(),
            "title": item["title"], "cover": item["cover"],
            "code": gen_code(License.objects.filter(user=user), "LIC-"),
        },
    )
    return lic


@api_login
def licenses(request):
    if request.method == "GET":
        return ok({"licenses": [license_json(l) for l in License.objects.filter(user=request.api_user)]})
    return fail("روش مجاز نیست.", 405)


@api_login
def orders(request):
    if request.method == "GET":
        return ok({"orders": [order_json(o) for o in Order.objects.filter(user=request.api_user)]})

    if request.method == "POST":
        user = request.api_user
        pay_online = str(read_body(request).get("pay") or "") == "online"
        # the user-row lock serializes concurrent checkouts of the same
        # account — ownership/duplicate checks can not race
        with transaction.atomic():
            user = User.objects.select_for_update().get(pk=user.pk)
            items = cart_items(user)
            if not items:
                return fail("سبد خرید شما خالی است.")
            # reject items the user already owns
            owned = owned_course_ids(user)
            dup = [it["id"] for it in items if it["id"] in owned]
            if dup:
                return fail("برخی دوره‌ها از قبل در حساب شما موجود است: " + ", ".join(dup))
            # defense in depth: block a second simultaneous purchase of a
            # course that sits in an open (pending) order
            clash = [it["id"] for it in items if it["id"] in pending_course_ids(user)]
            if clash:
                return fail("برای این دوره‌ها سفارش در انتظار پرداخت دارید؛ ابتدا همان سفارش را از پنل کاربری پرداخت یا لغو کنید: "
                            + ", ".join(clash))
            coupon_data = cart_coupon(user)
            total = sum(it["priceNum"] for it in items)
            discount = 0
            if coupon_data:
                discount = int(total * coupon_data["percent"] / 100)
            order = _create_order(user, items, discount, fulfill=not pay_online)
            if pay_online:
                order.status = Order.STATUS_PENDING
                order.save(update_fields=["status"])
            CartItem.objects.filter(user=user).delete()
            meta = CartMeta.objects.filter(user=user).first()
            if meta:
                meta.coupon = None
                meta.save(update_fields=["coupon"])
        return ok({"order": order_json(order)}, 201)
    return fail("روش مجاز نیست.", 405)


@api_login
def enroll_free(request):
    body = read_body(request)
    course = Course.objects.filter(id=str(body.get("course_id") or "")).first()
    if not course or not course.free:
        return fail("این دوره رایگان نیست یا پیدا نشد.")
    with transaction.atomic():
        user = User.objects.select_for_update().get(pk=request.api_user.pk)
        if course.id in owned_course_ids(user):
            return fail("قبلاً در این دوره ثبت‌نام کرده‌اید.")
        snapshot = item_snapshot(course)
        snapshot["priceNum"] = 0
        snapshot["free"] = True
        order = _create_order(user, [snapshot], 0)
    return ok({"order": order_json(order)}, 201)


@api_login
def order_cancel(request, code):
    """Cancel the signed-in user's own *pending* order.  Any open payment
    attempt of the order is canceled too, and the courses become
    buyable again (they were never granted — ownership is paid-only)."""
    limited = _rl(request, "order-cancel", 10, 3600, bucket="u:" + str(request.api_user.pk))
    if limited:
        return limited
    with transaction.atomic():
        order = (Order.objects.select_for_update()
                 .filter(code=str(code or ""), user=request.api_user).first())
        if not order:
            return fail("سفارش پیدا نشد.", 404)
        if order.status == Order.STATUS_PAID:
            return fail("این سفارش پرداخت شده است و قابل لغو نیست.")
        if order.status == Order.STATUS_CANCELED:
            return fail("این سفارش از قبل لغو شده است.")
        order.status = Order.STATUS_CANCELED
        order.save(update_fields=["status"])
        Payment.objects.filter(order=order, status=Payment.STATUS_PENDING) \
                       .update(status=Payment.STATUS_CANCELED)
    return ok({"order": order_json(order)})


# =====================================================================
# wallet
# =====================================================================
@api_login
def wallet(request):
    user = request.api_user
    balance = sum(WalletTx.objects.filter(user=user).values_list("amount", flat=True))
    if request.method == "GET":
        txs = [{"id": t.code, "amount": t.amount, "at": ms(t.created_at), "kind": t.kind}
               for t in WalletTx.objects.filter(user=user)]
        return ok({"balance": balance, "txs": txs})
    return fail("روش مجاز نیست.", 405)


TOPUP_MIN = 10000
TOPUP_MAX = 50000000


@api_login
def wallet_topup(request):
    """Wallet recharge goes through the payment gateway like every other
    payment: a Payment record is created (order=None) and the balance is
    credited ONLY in the verified callback — never on request.  The
    response carries the gateway redirect (sandbox simulator by default)."""
    body = read_body(request)
    try:
        amount = int(body.get("amount"))
    except (TypeError, ValueError):
        return fail("مبلغ معتبر نیست.")
    if amount < TOPUP_MIN:
        return fail("حداقل مبلغ شارژ ۱۰٬۰۰۰ تومان است.")
    if amount > TOPUP_MAX:
        return fail("حداکثر مبلغ هر شارژ ۵۰٬۰۰۰٬۰۰۰ تومان است.")
    limited = _rl(request, "topup", 10, 3600, bucket="u:" + str(request.api_user.pk))
    if limited:
        return limited
    pay = Payment.objects.create(
        code=gen_code(Payment.objects.filter(user=request.api_user), "PAY-"),
        user=request.api_user, amount=amount,
        method=get_gateway().name,
    )
    authority, redirect_url = get_gateway().init(pay)
    pay.authority = authority
    pay.save(update_fields=["authority"])
    return ok({"payment": payment_json(pay), "redirect": redirect_url}, 201)


# =====================================================================
# tickets
# =====================================================================
@api_login
def tickets(request):
    user = request.api_user
    if request.method == "GET":
        return ok({"tickets": [ticket_json(t) for t in Ticket.objects.filter(user=user)]})

    if request.method == "POST":
        limited = _rl(request, "ticket-new", 5, 1800, bucket="u:" + str(user.pk))
        if limited:
            return limited
        body = read_body(request)
        errors = {}
        subject = str(body.get("subject") or "").strip()
        message = str(body.get("message") or "").strip()
        dept = str(body.get("dept") or "tech")
        prio = str(body.get("prio") or "mid")
        course_id = str(body.get("course") or "")
        if len(subject) < 5:
            errors["tsubject"] = "موضوع حداقل باید ۵ کاراکتر باشد."
        if len(message) < 10:
            errors["tmsg"] = "متن پیام حداقل باید ۱۰ کاراکتر باشد."
        if dept not in DEPT_VALUES:
            dept = "tech"
        if prio not in PRIO_VALUES:
            prio = "mid"
        if course_id and not Course.objects.filter(id=course_id).exists():
            course_id = ""
        if errors:
            return fail("اطلاعات ناقص است.", errors=errors)
        ticket = Ticket.objects.create(
            code=gen_code(Ticket.objects.filter(user=user), "TK-"), user=user,
            subject=subject[:80], dept=dept, prio=prio, course_slug=course_id,
        )
        TicketMessage.objects.create(ticket=ticket, text=message)
        return ok({"ticket": ticket_json(ticket)}, 201)
    return fail("روش مجاز نیست.", 405)


def _own_ticket(request, code):
    return Ticket.objects.filter(user=request.api_user, code=str(code or "")).first()


@api_login
def ticket_reply(request, code):
    ticket = _own_ticket(request, code)
    if not ticket:
        return fail("تیکت پیدا نشد.", 404)
    text = str(read_body(request).get("text") or "").strip()
    if len(text) < 2:
        return fail("متن پیام را بنویسید.", errors={"rtext": "متن پیام را بنویسید."})
    TicketMessage.objects.create(ticket=ticket, text=text)
    ticket.status = Ticket.STATUS_OPEN
    ticket.save(update_fields=["status"])
    from . import emailer
    emailer.ticket_reply(ticket, text, from_support=False)
    return ok({"ticket": ticket_json(ticket)})


@api_login
def ticket_status(request, code, action):
    ticket = _own_ticket(request, code)
    if not ticket:
        return fail("تیکت پیدا نشد.", 404)
    if action == "close":
        ticket.status = Ticket.STATUS_CLOSED
    elif action == "reopen":
        ticket.status = Ticket.STATUS_OPEN
    else:
        return fail("عملیات نامعتبر است.", 404)
    ticket.save(update_fields=["status"])
    return ok({"ticket": ticket_json(ticket)})


@api_login
def ticket_delete(request, code):
    ticket = _own_ticket(request, code)
    if not ticket:
        return fail("تیکت پیدا نشد.", 404)
    ticket.delete()
    return ok()


# =====================================================================
# questions (Q&A)
# =====================================================================
@api_login
def questions(request):
    user = request.api_user
    if request.method == "GET":
        return ok({"questions": [question_json(q) for q in Question.objects.filter(user=user)]})

    if request.method == "POST":
        body = read_body(request)
        errors = {}
        title = str(body.get("title") or "").strip()
        text = str(body.get("text") or "").strip()
        course_id = str(body.get("course") or "")
        if len(title) < 5:
            errors["qtitle"] = "عنوان سوال حداقل باید ۵ کاراکتر باشد."
        if len(text) < 10:
            errors["qbody"] = "جزئیات سوال حداقل باید ۱۰ کاراکتر باشد."
        if errors:
            return fail("اطلاعات ناقص است.", errors=errors)
        course = Course.objects.filter(id=course_id).first()
        q = Question.objects.create(
            code=gen_code(Question.objects.filter(user=user), "Q-"), user=user,
            course=course, course_slug=course.id if course else "",
            title=title[:100], text=text,
        )
        return ok({"question": question_json(q)}, 201)
    return fail("روش مجاز نیست.", 405)


@api_login
def question_delete(request, code):
    q = Question.objects.filter(user=request.api_user, code=str(code or "")).first()
    if not q:
        return fail("سوال پیدا نشد.", 404)
    q.delete()
    return ok()


# =====================================================================
# likes + comments
# =====================================================================
@api_login
def likes(request):
    if request.method == "GET":
        ids = list(CourseLike.objects.filter(user=request.api_user).values_list("course_id", flat=True))
        return ok({"ids": ids})
    if request.method == "POST":
        body = read_body(request)
        course = Course.objects.filter(id=str(body.get("course_id") or "")).first()
        if not course:
            return fail("دوره پیدا نشد.")
        liked = bool(body.get("liked"))
        existing = CourseLike.objects.filter(user=request.api_user, course=course).first()
        if liked and not existing:
            CourseLike.objects.create(user=request.api_user, course=course)
            course.likes += 1
        elif not liked and existing:
            existing.delete()
            course.likes = max(0, course.likes - 1)
        course.save(update_fields=["likes"])
        return ok({"liked": liked, "likes": course.likes})
    return fail("روش مجاز نیست.", 405)


@csrf_exempt
def course_comments(request, course_id):
    course = Course.objects.filter(id=course_id).first()
    if not course:
        return fail("دوره پیدا نشد.", 404)

    if request.method == "GET":
        return ok({"comments": comments_json(course)})

    user = bearer_user(request)
    if not user:
        return fail("برای ثبت نظر باید وارد حساب کاربری بشی.", 401)
    if request.method == "POST":
        limited = _rl(request, "comment", 15, 600, bucket="u:" + str(user.pk))
        if limited:
            return limited
        text = str(read_body(request).get("text") or "").strip()
        if len(text) < 5:
            return fail("متن نظر حداقل باید ۵ حرف باشه.")
        Comment.objects.create(course=course, user=user, name=user.name, text=text)
        return ok({"comments": comments_json(course)}, 201)
    return fail("روش مجاز نیست.", 405)


def comments_json(course):
    return [
        {"name": c.name, "text": c.text, "at": ms(c.created_at), "is_seed": c.is_seed}
        for c in course.comments.filter(is_approved=True)
    ]


# =====================================================================
# static frontend serving
# =====================================================================
def frontend_page(request, page="index.html"):
    """Serve the SPA-ish static frontend next to backend/ (dev convenience)."""
    from django.http import Http404

    if request.path == "robots.txt" or request.path.endswith("robots.txt"):
        page = "robots.txt"
    elif request.path in ("/", ""):
        page = "index.html"
    else:
        page = request.path.lstrip("/")
    import os
    from pathlib import Path

    target = (Path(settings.FRONTEND_DIR) / page).resolve()
    try:
        target.relative_to(Path(settings.FRONTEND_DIR).resolve())
    except ValueError:
        raise Http404()
    if not target.is_file():
        # a missing .html page → the site's own 404 page (works with DEBUG=True,
        # where Django skips handler404 and shows its technical page instead)
        if target.suffix.lower() == ".html":
            not_found = Path(settings.FRONTEND_DIR) / "404.html"
            if not_found.is_file():
                response = FileResponse(open(not_found, "rb"), content_type="text/html; charset=utf-8")
                response["Cache-Control"] = "no-cache"
                response.status_code = 404
                return response
        raise Http404()
    content_types = {
        ".html": "text/html; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml",
        ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8",
    }
    ctype = content_types.get(target.suffix.lower(), "application/octet-stream")
    response = FileResponse(open(target, "rb"), content_type=ctype)
    response["Cache-Control"] = "no-cache" if target.suffix in (".html", ".js", ".css") else "public, max-age=3600"
    return response


def frontend_404(request, exception=None):
    """Unknown non-API routes → the site's own 404 page (status 404)."""
    from pathlib import Path

    target = Path(settings.FRONTEND_DIR) / "404.html"
    if not target.is_file():
        from django.http import Http404
        raise Http404()
    response = FileResponse(open(target, "rb"), content_type="text/html; charset=utf-8")
    response["Cache-Control"] = "no-cache"
    return response


# =====================================================================
# admin — user management (site staff only; frontend: admin.html)
# =====================================================================
def admin_required(view):
    """Like api_login but only for staff accounts (403 otherwise)."""

    @csrf_exempt
    @require_http_methods(["GET", "POST", "PATCH", "PUT", "DELETE"])
    def wrapped(request, *args, **kwargs):
        user = admin_cookie_user(request) or bearer_user(request)
        if not user:
            return fail("برای این عملیات باید وارد حساب شوید.", 401)
        if not user.is_staff:
            return fail("این بخش فقط برای مدیر سایت است.", 403)
        request.api_user = user
        request.via_admin_cookie = True
        return view(request, *args, **kwargs)

    wrapped.__name__ = view.__name__
    return wrapped


def admin_user_row(u):
    """Compact user row for the users table."""
    balance = sum(WalletTx.objects.filter(user=u).values_list("amount", flat=True))
    return {
        "id": u.pk,
        "name": u.name,
        "phone": u.phone,
        "email": u.email or "",
        "provider": u.provider,
        "avatarColor": u.avatar_color,
        "bio": u.bio or "",
        "since": u.since or ms(u.last_login) or 0,
        "isStaff": bool(u.is_staff),
        "isActive": bool(u.is_active),
        "hasPassword": u.has_usable_password(),
        "orders": u.orders.count(),
        "paidOrders": u.orders.filter(total__gt=0).count(),
        "spent": sum(u.orders.values_list("total", flat=True)),
        "balance": balance,
        "openTickets": u.tickets.filter(status=Ticket.STATUS_OPEN).count(),
        "tickets": u.tickets.count(),
        "licenses": u.licenses.count(),
    }


@admin_required
def admin_stats_view(request):
    """Dashboard numbers for the management home page."""
    from django.db.models import Sum

    now = timezone.now()
    month_ago = now - timedelta(days=30)
    users = User.objects.all()
    orders = Order.objects.all()
    revenue = orders.aggregate(s=Sum("total"))["s"] or 0
    month_revenue = orders.filter(created_at__gte=month_ago).aggregate(s=Sum("total"))["s"] or 0
    return ok({
        "stats": {
            "users": users.count(),
            "staff": users.filter(is_staff=True).count(),
            "banned": users.filter(is_active=False).count(),
            "newUsers": users.filter(since__gte=int(month_ago.timestamp() * 1000)).count(),
            "orders": orders.count(),
            "revenue": revenue,
            "monthRevenue": month_revenue,
            "openTickets": Ticket.objects.filter(status=Ticket.STATUS_OPEN).count(),
            "unreadMessages": ContactMsg.objects.filter(done=False).count(),
            "licenses": License.objects.count(),
            "courses": Course.objects.count(),
            "comments": Comment.objects.count(),
        }
    })


@admin_required
def admin_users(request):
    """Full users list (front-end filters/sorts/paginates client-side)."""
    return ok({"users": [admin_user_row(u) for u in User.objects.order_by("-pk")]})


def _get_target_user(request, uid):
    u = User.objects.filter(pk=uid).first()
    if not u:
        return None, fail("کاربر پیدا نشد.", 404)
    return u, None


@admin_required
def admin_user_detail(request, uid):
    """GET = profile + everything; PATCH = edit; DELETE = remove account."""
    u, err = _get_target_user(request, uid)
    if err:
        return err

    if request.method == "GET":
        txs = [{"id": t.code, "at": ms(t.created_at), "amount": t.amount,
                "kind": t.kind, "note": t.note} for t in u.wallet_txs.all()]
        detail = admin_user_row(u)
        detail["settings"] = u.settings or {"deals": True, "sms": True}
        return ok({
            "user": detail,
            "orders": [order_json(o) for o in u.orders.all()],
            "tickets": [{
                "code": t.code, "subject": t.subject, "dept": t.dept, "prio": t.prio,
                "status": t.status, "at": ms(t.created_at),
                "messages": [{"at": ms(m.created_at), "text": m.text, "isSupport": m.is_support}
                             for m in t.messages.all()],
            } for t in u.tickets.all()],
            "licenses": [{
                "code": l.code, "title": l.title, "status": l.status, "at": ms(l.created_at),
            } for l in u.licenses.all()],
            "txs": txs,
        })

    if request.method in ("PATCH", "PUT"):
        body = read_body(request)
        errors = {}
        if "name" in body:
            name = str(body["name"]).strip()
            if len(name) < 3:
                errors["name"] = "نام و نام خانوادگی را کامل وارد کنید."
            else:
                u.name = name[:60]
        if "email" in body:
            email = str(body["email"]).strip().lower()
            if email:
                if not EMAIL_RE.match(email):
                    errors["email"] = "آدرس ایمیل معتبر نیست."
                elif User.objects.filter(email=email).exclude(pk=u.pk).exists():
                    errors["email"] = "این ایمیل قبلاً استفاده شده است."
                else:
                    u.email = email
            else:
                u.email = None
        if "bio" in body:
            u.bio = str(body["bio"]).strip()[:80]
        if "avatarColor" in body:
            try:
                u.avatar_color = max(0, int(body["avatarColor"]))
            except (TypeError, ValueError):
                errors["avatarColor"] = "رنگ آواتار معتبر نیست."
        if "isStaff" in body:
            if request.api_user.pk == u.pk and not body["isStaff"]:
                return fail("نمی‌توانید نقش مدیر را از حساب خودتان بگیرید.")
            u.is_staff = bool(body["isStaff"])
            _alog(request, "user-role", target=u.pk, detail="مدیر" if u.is_staff else "کاربر عادی")
        if "isActive" in body:
            if request.api_user.pk == u.pk and not body["isActive"]:
                return fail("نمی‌توانید حساب خودتان را مسدود کنید.")
            u.is_active = bool(body["isActive"])
            if not u.is_active:      # ban → kill every live session
                u.api_tokens.all().delete()
            _alog(request, "user-ban" if not u.is_active else "user-unban", target=u.pk, detail=u.name)
        if "password" in body and str(body["password"]):
            password = str(body["password"])
            if len(password) < 6:
                errors["password"] = "رمز عبور باید حداقل ۶ کاراکتر باشد."
            else:
                u.set_password(password)
        if errors:
            return fail("اطلاعات ناقص است.", errors=errors)

        if "walletDelta" in body:
            try:
                delta = int(body["walletDelta"])
            except (TypeError, ValueError):
                return fail(errors={"walletDelta": "مبلغ معتبر نیست."})
            if delta:
                balance = sum(u.wallet_txs.values_list("amount", flat=True))
                if balance + delta < 0:
                    return fail("کسر بیشتر از موجودی کیف پول امکان‌پذیر نیست.",
                                errors={"walletDelta": "کسر بیشتر از موجودی کیف پول امکان‌پذیر نیست."})
                WalletTx.objects.create(
                    user=u, code=gen_code(WalletTx.objects.all(), "ADJ-"), amount=delta,
                    kind="adjust", note=str(body.get("walletNote") or "")[:120],
                )
        u.ensure_defaults()
        u.save()
        return ok({"user": admin_user_row(u)})

    if request.method == "DELETE":
        if request.api_user.pk == u.pk:
            return fail("حذف حساب خودتان از پنل مدیریت امکان‌پذیر نیست.")
        name = u.name
        u.delete()
        return ok({"deleted": name})


@admin_required
def admin_messages(request):
    """Contact/teach form submissions — read, mark done, delete."""
    if request.method == "GET":
        return ok({"messages": [{
            "id": m.pk, "name": m.name, "email": m.email, "kind": m.kind,
            "subject": m.subject, "message": m.message, "done": m.done,
            "at": ms(m.created_at),
        } for m in ContactMsg.objects.all()]})

    return fail("متد پشتیبانی نمی‌شود.", 405)


@admin_required
def admin_message_detail(request, mid):
    if request.method in ("PATCH", "PUT"):
        m = ContactMsg.objects.filter(pk=mid).first()
        if not m:
            return fail("پیام پیدا نشد.", 404)
        body = read_body(request)
        if "done" in body:
            m.done = bool(body["done"])
            m.save(update_fields=["done"])
        return ok({"id": m.pk, "done": m.done})

    if request.method == "DELETE":
        m = ContactMsg.objects.filter(pk=mid).first()
        if not m:
            return fail("پیام پیدا نشد.", 404)
        m.delete()
        return ok()


@admin_required
def admin_orders(request):
    """Orders list for the management panel (client-side table)."""
    if request.method != "GET":
        return fail("روش مجاز نیست.", 405)
    qs = Order.objects.select_related("user").prefetch_related("items").all()
    status = request.GET.get("status") or ""
    q = (request.GET.get("q") or "").strip().lower()
    if status in (Order.STATUS_PENDING, Order.STATUS_PAID, Order.STATUS_CANCELED):
        qs = qs.filter(status=status)
    if q:
        qs = qs.filter(code__icontains=q) | qs.filter(user__name__icontains=q)
    rows = [{
        "code": o.code, "status": o.status, "total": o.total, "discount": o.discount,
        "at": ms(o.created_at),
        "user": {"id": o.user.pk, "name": o.user.name},
        "items": o.items.count(),
        "titles": "; ".join(it.title for it in o.items.all()[:3]),
    } for o in qs[:200]]
    return ok({"orders": rows})


@admin_required
def admin_order_detail(request, code):
    """GET = full detail; PATCH = staff decision on a pending order
    (action: mark-paid → fulfill licenses, cancel → release it)."""
    o = Order.objects.filter(code=str(code or "")).select_related("user").prefetch_related("items").first()
    if not o:
        return fail("سفارش پیدا نشد.", 404)

    if request.method == "GET":
        return ok({"order": {
            "code": o.code, "status": o.status, "total": o.total, "discount": o.discount,
            "at": ms(o.created_at),
            "user": {"id": o.user.pk, "name": o.user.name,
                     "email": o.user.email or "", "phone": o.user.phone},
            "items": [order_item_json(it) for it in o.items.all()],
            "payments": [payment_json(p) for p in o.payments.all()],
        }})

    if request.method in ("PATCH", "PUT"):
        action = str(read_body(request).get("action") or "")
        if o.status != Order.STATUS_PENDING:
            return fail("فقط سفارش «در انتظار پرداخت» قابل تغییر است؛ وضعیت فعلی: "
                        + o.get_status_display())
        if action == "mark-paid":
            # cash/offline payment confirmed by staff → fulfill like a gateway
            with transaction.atomic():
                o.status = Order.STATUS_PAID
                o.save(update_fields=["status"])
                Payment.objects.filter(order=o, status=Payment.STATUS_PENDING) \
                               .update(status=Payment.STATUS_PAID, paid_at=timezone.now())
                _fulfill_order(o, o.user)
            _alog(request, "order-paid", target=o.code,
                  detail=f"{o.total} تومان — {o.user.name}")
            from . import emailer
            emailer.purchase_receipt(o.user, o)
            return ok({"order": {"code": o.code, "status": o.status}})
        if action == "cancel":
            with transaction.atomic():
                o.status = Order.STATUS_CANCELED
                o.save(update_fields=["status"])
                Payment.objects.filter(order=o, status=Payment.STATUS_PENDING) \
                               .update(status=Payment.STATUS_CANCELED)
            _alog(request, "order-cancel", target=o.code, detail=o.user.name)
            return ok({"order": {"code": o.code, "status": o.status}})
        return fail("عملیات نامعتبر است؛ action باید mark-paid یا cancel باشد.",
                    errors={"action": "عملیات نامعتبر است."})
    return fail("روش مجاز نیست.", 405)


# =====================================================================
# payments — gateway flow (sandbox adapter; see api/payments.py)
# =====================================================================
def payment_json(p):
    return {
        "code": p.code, "order": p.order.code if p.order else None,
        "amount": p.amount, "method": p.method, "status": p.status,
        "authority": p.authority, "ref": p.ref,
        "at": ms(p.created_at), "paidAt": ms(p.paid_at) if p.paid_at else None,
    }


def _fulfill_order(order, user):
    """Mark the order paid + issue licenses — idempotent (get_or_create)."""
    order.status = Order.STATUS_PAID
    order.save(update_fields=["status"])
    for it in order.items.all():
        _issue_license(user, {"id": it.course_slug, "title": it.title,
                              "cover": it.cover})


@api_login
def payments(request):
    if request.method == "GET":
        pays = Payment.objects.filter(user=request.api_user).select_related("order")[:50]
        return ok({"payments": [payment_json(p) for p in pays]})

    if request.method == "POST":
        body = read_body(request)
        limited = _rl(request, "pay-init", 30, 3600, bucket="u:" + str(request.api_user.pk))
        if limited:
            return limited
        pay_code = str(body.get("payment") or "")
        if pay_code:
            # resume an existing pending attempt (order payment or wallet recharge)
            pay = Payment.objects.filter(code=pay_code, user=request.api_user).first()
            if not pay:
                return fail("پرداخت پیدا نشد.", 404)
            if pay.status != Payment.STATUS_PENDING:
                return fail("این پرداخت در وضعیت «" + pay.status + "» است و قابل ادامه نیست.")
        else:
            order = Order.objects.filter(code=str(body.get("order") or ""),
                                         user=request.api_user).first()
            if not order:
                return fail("سفارش پیدا نشد.", 404)
            if order.status == Order.STATUS_PAID:
                return fail("این سفارش قبلاً پرداخت شده است.")
            if order.status == Order.STATUS_CANCELED:
                return fail("این سفارش لغو شده است.")
            # init is idempotent: reuse the open attempt of the same order
            pay = order.payments.filter(status=Payment.STATUS_PENDING).first()
            if not pay:
                pay = Payment.objects.create(
                    code=gen_code(Payment.objects.filter(user=request.api_user), "PAY-"),
                    user=request.api_user, order=order,
                    amount=max(0, order.total - order.discount),
                    method=get_gateway().name,
                )
        authority, redirect_url = get_gateway().init(pay)
        pay.authority = authority
        pay.save(update_fields=["authority"])
        return ok({"payment": payment_json(pay), "redirect": redirect_url}, 201)
    return fail("روش مجاز نیست.", 405)


@api_login
def payment_status(request, code):
    p = Payment.objects.filter(code=code, user=request.api_user).select_related("order").first()
    if not p:
        return fail("پرداخت پیدا نشد.", 404)
    return ok({"payment": payment_json(p),
               "order": order_json(p.order) if p.order else None})


@api_login
def payment_callback(request, code):
    """The gateway returns here. Verification is idempotent: a duplicate
    callback returns the same result and never re-issues licenses nor
    re-credits the wallet."""
    p = Payment.objects.filter(code=code, user=request.api_user).select_related("order").first()
    if not p:
        return fail("پرداخت پیدا نشد.", 404)
    body = read_body(request)
    if str(body.get("authority") or "") != (p.authority or ""):
        return fail("توکن پرداخت معتبر نیست.", 403)

    if p.status == Payment.STATUS_PAID:          # duplicate callback → same answer
        return ok({"payment": payment_json(p),
                   "order": order_json(p.order) if p.order else None,
                   "already": True})
    if p.status != Payment.STATUS_PENDING:
        return fail("این پرداخت قابل تایید نیست.")

    paid, ref, reason = get_gateway().verify(p)
    if not paid:
        p.status = Payment.STATUS_FAILED
        p.save(update_fields=["status"])
        return fail("پرداخت تایید نشد" + (f": {reason}" if reason else "") + ".")
    with transaction.atomic():
        p.status = Payment.STATUS_PAID
        p.ref = ref
        p.paid_at = timezone.now()
        p.save()
        if p.order is not None:
            _fulfill_order(p.order, request.api_user)
            AdminLog.objects.create(admin=request.api_user, action="payment-paid",
                                    target=p.code,
                                    detail=f"{p.amount} تومان — سفارش {p.order.code}")
        else:
            # wallet recharge: credit the balance exactly once
            WalletTx.objects.create(
                user=request.api_user,
                code=gen_code(WalletTx.objects.filter(user=request.api_user), "WL-"),
                amount=p.amount, kind=WalletTx.KIND_TOPUP,
                note=f"شارژ آنلاین کیف پول — پرداخت {p.code}",
            )
    from . import emailer
    if p.order is not None:
        emailer.purchase_receipt(request.api_user, p.order)
    return ok({"payment": payment_json(p),
               "order": order_json(p.order) if p.order else None})


@api_login
def payment_cancel(request, code):
    p = Payment.objects.filter(code=code, user=request.api_user).first()
    if not p:
        return fail("پرداخت پیدا نشد.", 404)
    if p.status != Payment.STATUS_PENDING:
        return fail("فقط پرداختِ در انتظار قابل لغو است.")
    p.status = Payment.STATUS_CANCELED
    p.save(update_fields=["status"])
    return ok({"payment": payment_json(p)})


# =====================================================================
# admin — tickets / coupons / courses / activity log
# =====================================================================
def _alog(request, action, target="", detail=""):
    AdminLog.objects.create(admin=getattr(request, "api_user", None),
                            action=action, target=str(target)[:120],
                            detail=str(detail)[:220])


_FA_DIGITS = str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")


def _fa_num(n):
    return str(n).translate(_FA_DIGITS)


@admin_required
def admin_tickets(request):
    if request.method == "GET":
        qs = Ticket.objects.select_related("user").all()
        status = request.GET.get("status") or ""
        q = (request.GET.get("q") or "").strip().lower()
        if status in (Ticket.STATUS_OPEN, Ticket.STATUS_CLOSED):
            qs = qs.filter(status=status)
        if q:
            qs = qs.filter(subject__icontains=q) | qs.filter(user__name__icontains=q) | qs.filter(code__icontains=q)
        rows = [{
            "code": t.code, "subject": t.subject, "dept": t.dept, "prio": t.prio,
            "status": t.status, "at": ms(t.created_at),
            "user": {"id": t.user.pk, "name": t.user.name},
            "messages": t.messages.count(),
        } for t in qs[:100]]
        return ok({"tickets": rows})
    return fail("روش مجاز نیست.", 405)


@admin_required
def admin_ticket_detail(request, code):
    t = Ticket.objects.filter(code=code).select_related("user").first()
    if not t:
        return fail("تیکت پیدا نشد.", 404)
    return ok({"ticket": {
        "code": t.code, "subject": t.subject, "dept": t.dept, "prio": t.prio,
        "status": t.status, "at": ms(t.created_at),
        "user": {"id": t.user.pk, "name": t.user.name, "email": t.user.email,
                 "phone": t.user.phone},
        "courseSlug": t.course_slug,
        "messages": [{"at": ms(m.created_at), "text": m.text, "isSupport": m.is_support}
                     for m in t.messages.all()],
    }})


@admin_required
def admin_ticket_reply(request, code):
    t = Ticket.objects.filter(code=code).select_related("user").first()
    if not t:
        return fail("تیکت پیدا نشد.", 404)
    text = str(read_body(request).get("text") or "").strip()
    if len(text) < 2:
        return fail("متن پاسخ را بنویسید.", errors={"rtext": "متن پاسخ را بنویسید."})
    TicketMessage.objects.create(ticket=t, text=text, is_support=True)
    t.status = Ticket.STATUS_OPEN
    t.save(update_fields=["status"])
    _alog(request, "ticket-reply", target=code, detail=t.subject[:80])
    from . import emailer
    emailer.ticket_reply(t, text, from_support=True)
    return ok({"code": t.code, "status": t.status})


@admin_required
def admin_ticket_status(request, code, action):
    t = Ticket.objects.filter(code=code).first()
    if not t:
        return fail("تیکت پیدا نشد.", 404)
    if action == "close":
        t.status = Ticket.STATUS_CLOSED
    elif action == "reopen":
        t.status = Ticket.STATUS_OPEN
    else:
        return fail("عملیات نامعتبر.", 400)
    t.save(update_fields=["status"])
    _alog(request, "ticket-" + action, target=code, detail=t.subject[:80])
    return ok({"code": t.code, "status": t.status})


@admin_required
def admin_coupons(request):
    if request.method == "GET":
        return ok({"coupons": [{"code": c.code, "percent": c.percent, "active": c.active}
                               for c in Coupon.objects.all()]})
    if request.method == "POST":
        body = read_body(request)
        code = str(body.get("code") or "").strip().upper().replace(" ", "")
        errors = {}
        if not re.fullmatch(r"[A-Z0-9]{3,20}", code):
            errors["code"] = "کد تخفیف باید ۳ تا ۲۰ حرف انگلیسی/عدد باشد."
        try:
            percent = int(body.get("percent"))
            if not 1 <= percent <= 90:
                errors["percent"] = "درصد تخفیف باید بین ۱ تا ۹۰ باشد."
        except (TypeError, ValueError):
            errors["percent"] = "درصد تخفیف معتبر نیست."
        if errors:
            return fail("اطلاعات ناقص است.", errors=errors)
        if Coupon.objects.filter(code=code).exists():
            return fail("این کد قبلاً ثبت شده است.", errors={"code": "این کد قبلاً ثبت شده است."})
        Coupon.objects.create(code=code, percent=percent, active=True)
        _alog(request, "coupon-create", target=code, detail=f"{percent}٪")
        return ok({"coupon": {"code": code, "percent": percent, "active": True}}, 201)
    return fail("روش مجاز نیست.", 405)


@admin_required
def admin_coupon_detail(request, code):
    c = Coupon.objects.filter(code=code).first()
    if not c:
        return fail("کد تخفیف پیدا نشد.", 404)
    if request.method in ("PATCH", "PUT"):
        body = read_body(request)
        if "active" in body:
            c.active = bool(body["active"])
            _alog(request, "coupon-toggle", target=code, detail="فعال" if c.active else "غیرفعال")
        if "percent" in body:
            try:
                percent = int(body["percent"])
                if not 1 <= percent <= 90:
                    raise ValueError
                c.percent = percent
                _alog(request, "coupon-percent", target=code, detail=f"{percent}٪")
            except (TypeError, ValueError):
                return fail("درصد تخفیف باید بین ۱ تا ۹۰ باشد.", errors={"percent": "درصد تخفیف باید بین ۱ تا ۹۰ باشد."})
        c.save()
        return ok({"coupon": {"code": c.code, "percent": c.percent, "active": c.active}})
    if request.method == "DELETE":
        _alog(request, "coupon-delete", target=code)
        c.delete()
        return ok()
    return fail("روش مجاز نیست.", 405)


_COURSE_ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{1,39}$")
_COVER_RE = re.compile(r"^[A-Za-z0-9._/-]{1,80}$")  # also accepts uploads/<file>


def _body_int(body, key, default=0):
    try:
        return int(str(body.get(key, "")).strip() or default)
    except (TypeError, ValueError):
        return default


def _fa_price(n):
    """Catalog display strings use Persian digits with latin commas."""
    return f"{int(n):,}".translate(_FA_DIGITS)


@admin_required
def admin_courses(request):
    """GET: edit-ready course list + teacher/category pickers.
    POST: create a course (panel «افزودن دوره»)."""
    if request.method == "GET":
        rows = [{
            "id": c.id, "title": c.title, "teacher": c.teacher.name,
            "teacherSlug": c.teacher_id, "catSlug": c.cat_id,
            "status": c.status, "free": c.free, "isNew": c.is_new,
            "priceNum": c.price_num, "oldPriceNum": c.old_price_num,
            "off": c.off, "studentsNum": c.students_num, "rateNum": c.rate_num,
            "level": c.level, "topic": c.topic, "cover": c.cover,
            "hours": c.hours, "chapters": c.chapters, "videos": c.videos,
            "short": c.short, "desc": c.desc, "longDesc": c.long_desc,
            "saleUntil": int(_load_sales().get(c.id) or 0),
        } for c in Course.objects.select_related("teacher").all()]
        return ok({
            "courses": rows,
            "teachers": [{"slug": t.slug, "name": t.name} for t in Teacher.objects.all()],
            "cats": [{"slug": s.slug, "name": s.name} for s in Category.objects.all()],
        })
    if request.method == "POST":
        body = read_body(request)
        errors = {}
        cid = str(body.get("id") or "").strip().lower()
        title = str(body.get("title") or "").strip()
        if not _COURSE_ID_RE.match(cid):
            errors["id"] = "شناسه فقط حروف کوچک لاتین، رقم و خط‌تیره (۲ تا ۴۰ کاراکتر)."
        elif Course.objects.filter(id=cid).exists():
            errors["id"] = "این شناسه قبلاً استفاده شده است."
        if not title or len(title) > 200:
            errors["title"] = "عنوان دوره الزامی است (حداکثر ۲۰۰ کاراکتر)."
        teacher = Teacher.objects.filter(slug=str(body.get("teacher") or "").strip()).first()
        if not teacher:
            errors["teacher"] = "مدرس را انتخاب کنید."
        cat = Category.objects.filter(slug=str(body.get("cat") or "").strip()).first()
        if not cat:
            errors["cat"] = "دسته را انتخاب کنید."
        cover = str(body.get("cover") or "").strip()
        if cover and not _COVER_RE.match(cover):
            errors["cover"] = "نام فایل کاور معتبر نیست (مثلا c-php.webp)."
        if errors:
            return fail("اطلاعات دوره را کامل کنید.", 400, errors=errors)
        price_num = max(0, _body_int(body, "priceNum"))
        students_num = max(0, _body_int(body, "studentsNum"))
        c = Course.objects.create(
            id=cid, title=title,
            short=str(body.get("short") or "").strip()[:120],
            desc=str(body.get("desc") or "").strip()[:500],
            long_desc=str(body.get("longDesc") or "").strip()[:5000],
            cover=cover or "c-php.webp",
            teacher=teacher, cat=cat,
            rate=_fa_num(5), rate_num=5,
            level=str(body.get("level") or "مقدماتی").strip()[:40],
            price=_fa_price(price_num) if price_num else "",
            price_num=price_num,
            students=_fa_num(students_num) if students_num else "",
            students_num=students_num,
            topic=str(body.get("topic") or "").strip()[:60],
            is_new=bool(body.get("isNew")), free=bool(body.get("free")),
            hours=str(body.get("hours") or "").strip()[:8],
            chapters=str(body.get("chapters") or "").strip()[:8],
            videos=str(body.get("videos") or "").strip()[:8],
        )
        _alog(request, "course-create", target=c.id, detail="افزودن دوره: " + c.title)
        return ok({"course": {"id": c.id, "title": c.title}}, status=201)
    return fail("روش مجاز نیست.", 405)


@admin_required
def admin_course_detail(request, course_id):
    c = Course.objects.filter(id=course_id).select_related("teacher").first()
    if not c:
        return fail("دوره پیدا نشد.", 404)
    if request.method in ("PATCH", "PUT"):
        body = read_body(request)
        changes = []
        errors = {}

        def _txt(key, attr, label, mx):
            if key not in body:
                return
            v = str(body[key] or "").strip()
            if len(v) > mx:
                errors[key] = label + ": حداکثر " + _fa_num(mx) + " کاراکتر."
                return
            if getattr(c, attr) != v:
                setattr(c, attr, v)
                changes.append(label)

        if "title" in body:
            t = str(body.get("title") or "").strip()
            if not t or len(t) > 200:
                errors["title"] = "عنوان الزامی است (حداکثر ۲۰۰ کاراکتر)."
            elif c.title != t:
                c.title = t
                changes.append("عنوان")
        _txt("short", "short", "خلاصه", 120)
        _txt("desc", "desc", "توضیح کوتاه", 500)
        _txt("longDesc", "long_desc", "توضیح کامل", 5000)
        _txt("topic", "topic", "موضوع", 60)
        _txt("level", "level", "سطح", 40)
        _txt("hours", "hours", "ساعت", 8)
        _txt("chapters", "chapters", "فصل", 8)
        _txt("videos", "videos", "ویدیو", 8)
        if "cover" in body:
            cv = str(body["cover"] or "").strip()
            if cv and not _COVER_RE.match(cv):
                errors["cover"] = "نام فایل کاور معتبر نیست."
            elif c.cover != cv:
                c.cover = cv or "c-php.webp"
                changes.append("کاور")
        if "status" in body:
            new_status = str(body["status"]).strip()
            if new_status not in ("", "soon"):
                errors["status"] = "وضعیت فقط می‌تواند «فعال» یا «به‌زودی» باشد."
            elif c.status != new_status:
                c.status = new_status
                changes.append("وضعیت")
        if "offNum" in body:
            off = _body_int(body, "offNum")
            if not 0 <= off <= 90:
                errors["offNum"] = "درصد تخفیف باید بین ۰ تا ۹۰ باشد."
            else:
                new_off = _fa_num(off) + "٪" if off else ""
                if c.off != new_off:
                    c.off = new_off
                    changes.append("تخفیف")
        if "saleUntil" in body:
            # timed discount end (epoch ms; 0/empty = no limit).  Stored in
            # course_sales.json — when it passes, catalog serves regular price.
            try:
                v = max(0, int(body["saleUntil"] or 0))
            except Exception:
                v = -1
            if v < 0:
                errors["saleUntil"] = "تاریخ پایان تخفیف معتبر نیست."
            else:
                sales = _load_sales()
                cur_sale = int(sales.get(c.id) or 0)
                if cur_sale != v:
                    if v:
                        sales[c.id] = v
                    else:
                        sales.pop(c.id, None)
                    _save_sales(sales)
                    changes.append("پایان تخفیف")
        if "priceNum" in body:
            n = max(0, _body_int(body, "priceNum"))
            if c.price_num != n:
                c.price_num = n
                c.price = _fa_price(n) if n else ""
                changes.append("قیمت")
        if "oldPriceNum" in body:
            n = max(0, _body_int(body, "oldPriceNum"))
            if c.old_price_num != n:
                c.old_price_num = n
                c.old_price = _fa_price(n) if n else ""
                changes.append("قیمت قبل از تخفیف")
        if "studentsNum" in body:
            n = max(0, _body_int(body, "studentsNum"))
            if c.students_num != n:
                c.students_num = n
                c.students = _fa_num(n) if n else ""
                changes.append("تعداد دانشجو")
        if "rateNum" in body:
            n = min(5, max(1, _body_int(body, "rateNum", 5)))
            if c.rate_num != n:
                c.rate_num = n
                c.rate = _fa_num(n)
                changes.append("امتیاز")
        if "free" in body:
            fv = bool(body["free"])
            if c.free != fv:
                c.free = fv
                changes.append("رایگان/نقدی")
        if "isNew" in body:
            nv = bool(body["isNew"])
            if c.is_new != nv:
                c.is_new = nv
                changes.append("جدید")
        if "teacher" in body:
            t = Teacher.objects.filter(slug=str(body["teacher"] or "").strip()).first()
            if not t:
                errors["teacher"] = "مدرس پیدا نشد."
            elif c.teacher_id != t.slug:
                c.teacher = t
                changes.append("مدرس")
        if "cat" in body:
            k = Category.objects.filter(slug=str(body["cat"] or "").strip()).first()
            if not k:
                errors["cat"] = "دسته پیدا نشد."
            elif c.cat_id != k.slug:
                c.cat = k
                changes.append("دسته")
        if errors:
            return fail("اطلاعات ارسالی درست نیست.", 400, errors=errors)
        if changes:
            c.save()
            _alog(request, "course-update", target=c.id, detail="، ".join(changes))
        return ok({"course": {"id": c.id, "title": c.title, "status": c.status,
                              "off": c.off, "priceNum": c.price_num, "free": c.free}})
    if request.method == "DELETE":
        cid, title = c.id, c.title
        try:
            c.delete()
        except Exception:
            return fail("حذف این دوره ممکن است (ارجاع در سفارش‌ها).", 400)
        _alog(request, "course-delete", target=cid, detail="حذف دوره: " + title)
        return ok({"deleted": cid})
    return fail("روش مجاز نیست.", 405)


@csrf_exempt
@require_http_methods(["GET"])
def site_settings(request):
    """Public: every page boot pulls this to paint name/logo/theme/banners."""
    return ok({"settings": _load_site_settings()})


@admin_required
def admin_site_settings(request):
    """GET: current settings. POST: whitelist-merged save + admin log."""
    if request.method == "GET":
        return ok({"settings": _load_site_settings()})
    body = read_body(request)
    cur = _load_site_settings()
    changed = []

    def _s(key, mx):
        if key in body:
            v = str(body[key] or "").strip()[:mx]
            if cur.get(key) != v:
                cur[key] = v
                changed.append(key)

    for key, mx in (("siteName", 40), ("tagline", 80), ("logo", 200), ("heroTitle", 120),
                    ("heroDesc", 300), ("heroBtn", 40), ("bannerTgTitle", 120), ("bannerTgSub", 120),
                    ("bannerIgTitle", 120), ("bannerIgSub", 120), ("footerText", 300),
                    ("contactPhone", 30), ("contactEmail", 120), ("gatewayProvider", 30), ("gatewayKey", 120)):
        _s(key, mx)
    for key in ("accent", "accentDark", "accentSoft"):
        if key in body:
            v = str(body[key] or "").strip()[:9]
            if re.match(r"^#[0-9a-fA-F]{6}$", v) and cur.get(key) != v:
                cur[key] = v
                changed.append(key)
    if "bannerOn" in body:
        v = bool(body["bannerOn"])
        if cur["bannerOn"] != v:
            cur["bannerOn"] = v
            changed.append("bannerOn")
    if "otpMode" in body:
        v = str(body["otpMode"] or "").strip()
        if v not in ("sandbox", "gateway"):
            return fail("حالت پیامک فقط «سندباکس» یا «درگاه پیامک» است.", 400,
                        errors={"otpMode": "مقدار مجاز: sandbox یا gateway."})
        if cur["otpMode"] != v:
            cur["otpMode"] = v
            changed.append("otpMode")
    if "social" in body and isinstance(body.get("social"), dict):
        for k in ("instagram", "telegram", "youtube"):
            v = str(body["social"].get(k) or "").strip()[:200]
            if cur["social"][k] != v:
                cur["social"][k] = v
                changed.append("social." + k)
    _save_site_settings(cur)
    if changed:
        _alog(request, "settings-update", target="site-settings", detail="بروزرسانی: " + "، ".join(changed))
    return ok({"settings": cur, "changed": changed})


@admin_required
def admin_upload(request):
    """Image upload (logo / course covers) → /uploads/<name>."""
    if request.method != "POST":
        return fail("روش مجاز نیست.", 405)
    f = request.FILES.get("file")
    if not f:
        return fail("فایلی ارسال نشد.", 400)
    ext = Path(f.name).suffix.lower()
    if ext not in (".png", ".jpg", ".jpeg", ".webp", ".svg", ".gif"):
        return fail("فقط تصویر (png/jpg/webp/svg/gif) مجاز است.", 400,
                    errors={"file": "فرمت فایل مجاز نیست."})
    if f.size > 3 * 1024 * 1024:
        return fail("حجم فایل باید کمتر از ۳ مگابایت باشد.", 400,
                    errors={"file": "حداکثر حجم ۳ مگابایت است."})
    name = "u_" + secrets.token_hex(6) + ext
    d = _uploads_dir()
    (d / name).write_bytes(f.read())
    _alog(request, "upload", target=name, detail="آپلود تصویر (" + str(f.size) + " بایت)")
    return ok({"url": "/uploads/" + name})


@require_http_methods(["GET"])
def upload_serve(request, p):
    """Local-dev fallback for /uploads/<name> (live Apache serves the dir)."""
    d = _uploads_dir().resolve()
    f = (d / p).resolve()
    if not str(f).startswith(str(d)) or not f.is_file():
        return fail("فایل پیدا نشد.", 404)
    return FileResponse(f.open("rb"))


@csrf_exempt


@admin_required
def admin_api_status(request):
    """Deep API/OTP health for the panel's «وضعیت API» section."""
    if request.method != "GET":
        return fail("روش مجاز نیست.", 405)
    t0 = time.monotonic()
    db_ok = True
    try:
        with connection.cursor() as cur:
            cur.execute("SELECT 1")
    except Exception:
        db_ok = False
    cache_ok = True
    try:
        cache.set("sabz_probe", "1", 10)
        cache_ok = cache.get("sabz_probe") == "1"
    except Exception:
        cache_ok = False
    day_ago = timezone.now() - timedelta(hours=24)
    return ok({
        "version": "1.0",
        "demoOtp": bool(settings.DEMO_OTP),
        "otpTtl": settings.OTP_TTL_SECONDS,
        "otpMaxTries": settings.OTP_MAX_TRIES,
        "dbOk": db_ok,
        "cacheOk": cache_ok,
        "dbLatencyMs": int((time.monotonic() - t0) * 1000),
        "debug": bool(settings.DEBUG),
        "counts": {
            "users": User.objects.count(),
            "staff": User.objects.filter(is_staff=True).count(),
            "courses": Course.objects.count(),
            "otps24h": Otp.objects.filter(created_at__gte=day_ago).count(),
            "tokens": ApiToken.objects.count(),
            "orders": Order.objects.count(),
        },
        "time": ms(timezone.now()),
    })


@admin_required
def admin_log_view(request):
    rows = [{
        "id": l.pk, "action": l.action, "target": l.target, "detail": l.detail,
        "admin": l.admin.name if l.admin else "—", "at": ms(l.created_at),
    } for l in AdminLog.objects.all()[:150]]
    return ok({"log": rows})


# =====================================================================
# dedicated admin authentication (secret admin page, cookie session)
# =====================================================================
# Design: the secret admin page never holds a token in JS storage. The
# login endpoint verifies id+password, then issues a random session key
# stored server-side (cache, TTL 60 min) and referenced by an HttpOnly
# SameSite=Strict cookie. Cookie requests must ALSO carry the custom
# X-Sabz-Admin header — a cross-site form cannot send it without passing
# a CORS preflight, so the cookie path is CSRF-safe without Django CSRF.
ADMIN_COOKIE = "sabz_admin_sess"
ADMIN_TTL = 3600  # 60 minutes


def admin_cookie_user(request):
    """Staff user for cookie sessions; None when header/cookie/session invalid."""
    if request.META.get("HTTP_X_SABZ_ADMIN") != "1":
        return None
    raw = request.COOKIES.get(ADMIN_COOKIE)
    if not raw or len(raw) > 100 or not re.match(r"^[A-Za-z0-9_-]+$", raw):
        return None
    data = cache.get("adm_sess:" + raw)
    if not data or data.get("exp", 0) < int(time.time()):
        return None
    return User.objects.filter(pk=data.get("uid"), is_active=True, is_staff=True).first()


def _admin_session_create(user):
    token = secrets.token_urlsafe(32)
    cache.set("adm_sess:" + token, {"uid": user.pk, "exp": int(time.time()) + ADMIN_TTL}, timeout=ADMIN_TTL)
    return token


@csrf_exempt
@require_http_methods(["POST"])
def admin_auth_login(request):
    """POST {id, password} — id is the admin handle (PIXEL) or email."""
    limited = _rl(request, "admin_login", 5, 300)
    if limited:
        return limited
    body = read_body(request)
    ident = str(body.get("id") or "").strip()
    password = str(body.get("password") or "")
    if not ident or not password:
        return fail("شناسه و رمز عبور مدیر را وارد کنید.")
    user = User.objects.filter(is_staff=True, is_active=True).filter(
        Q(name__iexact=ident) | Q(email__iexact=ident)).first()
    if not user or not user.check_password(password):
        AdminLog.objects.create(admin=None, action="admin-login-failed",
                                detail="شناسه: " + ident[:60] + " — ip: " + client_ip(request))
        return fail("شناسه یا رمز عبور مدیر اشتباه است.", 401)
    token = _admin_session_create(user)
    resp = ok({"name": user.name, "ttl": ADMIN_TTL})
    resp.set_cookie(ADMIN_COOKIE, token, max_age=ADMIN_TTL, httponly=True,
                    samesite="Strict", secure=request.is_secure(), path="/")
    AdminLog.objects.create(admin=user, action="admin-login",
                            detail="ورود موفق مدیر — ip: " + client_ip(request))
    return resp


@csrf_exempt
@require_http_methods(["GET"])
def admin_auth_me(request):
    """Session probe for the admin page gate (cookie or bearer staff)."""
    if admin_cookie_user(request):
        return ok({"name": (admin_cookie_user(request) or User()).name, "via": "cookie"})
    user = bearer_user(request)
    if not user or not user.is_staff or not user.is_active:
        return fail("نشست مدیر فعال نیست.", 401)
    return ok({"name": user.name, "via": "token"})


@csrf_exempt
@require_http_methods(["POST"])
def admin_auth_logout(request):
    raw = request.COOKIES.get(ADMIN_COOKIE)
    if raw and request.META.get("HTTP_X_SABZ_ADMIN") == "1":
        u = admin_cookie_user(request)
        if u:
            AdminLog.objects.create(admin=u, action="admin-logout")
        cache.delete("adm_sess:" + raw)
    resp = ok({"bye": True})
    resp.delete_cookie(ADMIN_COOKIE, path="/")
    return resp


# =====================================================================
# admin — comments moderation + articles (read-only, static catalog)
# =====================================================================
@admin_required
def admin_comments(request):
    rows = [{
        "id": c.pk, "course": c.course_id, "courseTitle": c.course.title,
        "name": c.name, "text": c.text, "approved": c.is_approved,
        "isSeed": c.is_seed, "at": ms(c.created_at),
    } for c in Comment.objects.select_related("course").all()[:500]]
    return ok({"comments": rows})


@admin_required
def admin_comment_detail(request, cid):
    c = Comment.objects.filter(pk=cid).first()
    if not c:
        return fail("نظر پیدا نشد.", 404)
    if request.method == "PATCH":
        approved = read_body(request).get("approved")
        c.is_approved = bool(approved)
        c.save()
        _alog(request, "comment-moderate", target=c.pk,
              detail="تایید" if c.is_approved else "پنهان")
        return ok({"comment": {"id": c.pk, "approved": c.is_approved}})
    if request.method == "DELETE":
        _alog(request, "comment-delete", target=c.pk, detail=(c.text or "")[:80])
        c.delete()
        return ok({})
    return fail("روش مجاز نیست.", 405)
