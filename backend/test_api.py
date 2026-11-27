"""Full API test-suite — run with:  python manage.py test

Covers: ping/catalog, auth (OTP register/login, password login, reset,
logout), profile (/me CRUD + password), cart + coupon, orders + free
enrollment + automatic license issuing, licenses list, wallet, tickets,
questions, likes and course comments.
"""

import re

from django.test import TestCase, override_settings
from django.test.utils import override_settings as _os  # noqa: F401  (clarity)

from api.models import Course, License, Order, User


class ApiCase(TestCase):
    """Shared helpers — every test talks to the API like the front-end."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        # rate limiter off for the general suite — dedicated tests enable it
        from django.conf import settings as s
        s.THROTTLE_DISABLED = True
        # the test database starts empty — seed the catalog once
        from django.core.management import call_command

        from api.models import Course

        if not Course.objects.exists():
            call_command("seed_catalog", verbosity=0)

    def post(self, path, body=None, token=None):
        return self.json("POST", path, body, token)

    def get(self, path, token=None):
        return self.json("GET", path, None, token)

    def patch(self, path, body=None, token=None):
        return self.json("PATCH", path, body, token)

    def delete(self, path, body=None, token=None):
        return self.json("DELETE", path, body, token)

    def json(self, method, path, body, token):
        from django.test import Client

        c = Client()
        kw = {"content_type": "application/json"}
        if body is not None:
            kw["data"] = self._dumps(body)
        if token:
            kw["HTTP_AUTHORIZATION"] = "Token " + token
        return getattr(c, method.lower())(path, **kw)

    @staticmethod
    def _dumps(body):
        import json

        return json.dumps(body)

    # ---- flows -------------------------------------------------------
    def register(self, phone="09120000001", name="کاربر تست", email="t1@example.com", password="secret1"):
        """Registration is email-only (the phone param is kept for call-site compat)."""
        r = self.post("/api/auth/request-code/", {"identity": email, "purpose": "register"})
        self.assertEqual(r.status_code, 200, r.content)
        code = r.json()["dev_code"]
        r = self.post("/api/auth/verify/", {
            "identity": email, "code": code, "purpose": "register",
            "profile": {"name": name, "pass": password},
        })
        self.assertEqual(r.status_code, 200, r.content)
        data = r.json()
        return data["token"], data["user"]

    def login_otp(self, identity):
        r = self.post("/api/auth/request-code/", {"identity": identity, "purpose": "login"})
        self.assertEqual(r.status_code, 200, r.content)
        code = r.json()["dev_code"]
        r = self.post("/api/auth/verify/", {"identity": identity, "code": code, "purpose": "login"})
        self.assertEqual(r.status_code, 200, r.content)
        return r.json()

    def buy(self, token, course_id="php"):
        self.post("/api/cart/", {"course_id": course_id}, token)
        r = self.post("/api/orders/", {}, token)
        self.assertEqual(r.status_code, 201, r.content)
        return r.json()["order"]


# =====================================================================
# contact / teach request (public)
# =====================================================================
class ContactTests(ApiCase):
    def _post(self, **kw):
        body = {"name": "سارا محمدی", "email": "sara@example.com", "kind": "support",
                "subject": "سوال قبل از خرید", "message": "آیا دوره ری‌اکت پیش‌نیاز مشخصی دارد؟"}
        body.update(kw)
        return self.post("/api/contact/", body)

    def test_valid_message_stored(self):
        r = self._post()
        self.assertEqual(r.status_code, 201, r.content)
        self.assertTrue(r.json()["ok"])
        from api.models import ContactMsg

        self.assertEqual(ContactMsg.objects.count(), 1)
        self.assertEqual(ContactMsg.objects.first().kind, "support")

    def test_teach_request(self):
        r = self._post(kind="teach", subject="درخواست تدریس",
                       message="پنج سال سابقه دولوپری فرانت‌اند دارم و دوره تدریس کرده‌ام.")
        self.assertEqual(r.status_code, 201)
        from api.models import ContactMsg

        self.assertEqual(ContactMsg.objects.filter(kind="teach").count(), 1)

    def test_validation_errors(self):
        r = self._post(name="ا")
        self.assertEqual(r.status_code, 400)
        self.assertIn("name", r.json()["errors"])
        r = self._post(email="bad")
        self.assertEqual(r.status_code, 400)
        self.assertIn("email", r.json()["errors"])
        r = self._post(message="کم")
        self.assertEqual(r.status_code, 400)
        self.assertIn("message", r.json()["errors"])

    def test_only_post_allowed(self):
        r = self.get("/api/contact/")
        self.assertEqual(r.status_code, 405)


# =====================================================================
# basics
# =====================================================================
class BasicsTests(ApiCase):
    def test_ping(self):
        r = self.get("/api/ping/")
        self.assertEqual(r.status_code, 200)
        data = r.json()
        self.assertTrue(data["ok"])
        self.assertTrue(data["demo_otp"])

    def test_catalog(self):
        r = self.get("/api/catalog/")
        data = r.json()
        self.assertTrue(data["ok"])
        self.assertGreater(len(data["courses"]), 10)
        ids = [c["id"] for c in data["courses"]]
        self.assertIn("php", ids)
        self.assertIn("css-free", ids)

    def test_frontend_page_served(self):
        r = self.get("/index.html")
        self.assertEqual(r.status_code, 200)
        self.assertContains(r, "سبزلرن")


# =====================================================================
# auth
# =====================================================================
class AuthTests(ApiCase):
    def test_register_flow_creates_user_and_token(self):
        token, user = self.register()
        self.assertTrue(token)
        self.assertEqual(user["name"], "کاربر تست")
        self.assertEqual(user["provider"], "email")
        self.assertEqual(user["email"], "t1@example.com")
        self.assertIsNone(user["phone"])
        self.assertTrue(User.objects.filter(email="t1@example.com").exists())

    def test_register_is_email_only(self):
        r = self.post("/api/auth/request-code/", {"identity": "09120000001", "purpose": "register"})
        self.assertEqual(r.status_code, 400)
        self.assertIn("ایمیل", r.json()["error"])

    def test_register_twice_rejected(self):
        self.register()
        r = self.post("/api/auth/request-code/", {"identity": "t1@example.com", "purpose": "register"})
        self.assertEqual(r.status_code, 400)
        self.assertIn("قبلاً ثبت‌نام", r.json()["error"])

    def test_register_requires_valid_profile(self):
        self.post("/api/auth/request-code/", {"identity": "t3@example.com", "purpose": "register"})
        r = self.post("/api/auth/verify/", {
            "identity": "t3@example.com", "code": "00000", "purpose": "register",
            "profile": {"name": "ا", "pass": "12"},
        })
        # wrong code / invalid profile both fail
        self.assertEqual(r.status_code, 400)

    def test_login_otp_flow(self):
        self.register()
        data = self.login_otp("t1@example.com")
        self.assertTrue(data["token"])
        self.assertEqual(data["user"]["email"], "t1@example.com")

    def test_login_request_code_unknown_user(self):
        r = self.post("/api/auth/request-code/", {"identity": "unknown@example.com", "purpose": "login"})
        self.assertEqual(r.status_code, 400)

    def test_wrong_code_rejected(self):
        self.register()
        self.post("/api/auth/request-code/", {"identity": "t1@example.com", "purpose": "login"})
        r = self.post("/api/auth/verify/", {"identity": "t1@example.com", "code": "00000", "purpose": "login"})
        self.assertEqual(r.status_code, 400)

    def test_password_login(self):
        self.register(password="abcdef")
        r = self.post("/api/auth/login/", {"identity": "t1@example.com", "password": "abcdef"})
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.json()["token"])
        r = self.post("/api/auth/login/", {"identity": "t1@example.com", "password": "wrong!"})
        self.assertEqual(r.status_code, 400)

    def test_reset_password_flow(self):
        self.register(password="abcdef")
        r = self.post("/api/auth/request-code/", {"identity": "t1@example.com", "purpose": "reset"})
        code = r.json()["dev_code"]
        r = self.post("/api/auth/verify/", {"identity": "t1@example.com", "code": code, "purpose": "reset"})
        reset_token = r.json()["reset_token"]
        r = self.post("/api/auth/reset-password/", {
            "identity": "t1@example.com", "reset_token": reset_token, "password": "newpass1",
        })
        self.assertEqual(r.status_code, 200)
        r = self.post("/api/auth/login/", {"identity": "t1@example.com", "password": "newpass1"})
        self.assertEqual(r.status_code, 200)

    def test_reset_password_flow_for_email_account(self):
        """Forgot-password must work for email-registered accounts too."""
        self.register(email="onlymail@example.com", password="abcdef")
        r = self.post("/api/auth/request-code/", {"identity": "onlymail@example.com", "purpose": "reset"})
        self.assertEqual(r.status_code, 200, r.content)
        code = r.json()["dev_code"]
        r = self.post("/api/auth/verify/", {"identity": "onlymail@example.com", "code": code, "purpose": "reset"})
        reset_token = r.json()["reset_token"]
        r = self.post("/api/auth/reset-password/", {
            "identity": "onlymail@example.com", "reset_token": reset_token, "password": "newmail1",
        })
        self.assertEqual(r.status_code, 200)
        r = self.post("/api/auth/login/", {"identity": "onlymail@example.com", "password": "newmail1"})
        self.assertEqual(r.status_code, 200)

    def test_logout_revokes_token(self):
        token, _ = self.register()
        r = self.post("/api/auth/logout/", {}, token)
        self.assertEqual(r.status_code, 200)
        r = self.get("/api/me/", token)
        self.assertEqual(r.status_code, 401)

    def test_email_identity_login(self):
        self.register(email="t2@example.com")
        data = self.login_otp("t2@example.com")
        self.assertTrue(data["token"])

    def test_me_requires_token(self):
        r = self.get("/api/me/")
        self.assertEqual(r.status_code, 401)


# =====================================================================
# profile (/me)
# =====================================================================
class MeTests(ApiCase):
    def setUp(self):
        self.token, self.user = self.register()

    def test_get_me(self):
        r = self.get("/api/me/", self.token)
        self.assertEqual(r.status_code, 200)
        user = r.json()["user"]
        self.assertEqual(user["email"], "t1@example.com")
        self.assertTrue(user["hasPassword"])

    def test_patch_profile_fields(self):
        r = self.patch("/api/me/", {"name": "نام تازه", "bio": "علاقه‌مند به فرانت‌اند",
                                    "avatarColor": 3, "email": "new@example.com"}, self.token)
        self.assertEqual(r.status_code, 200, r.content)
        user = r.json()["user"]
        self.assertEqual(user["name"], "نام تازه")
        self.assertEqual(user["bio"], "علاقه‌مند به فرانت‌اند")
        self.assertEqual(user["avatarColor"], 3)
        self.assertEqual(user["email"], "new@example.com")

    def test_patch_name_too_short(self):
        r = self.patch("/api/me/", {"name": "ا"}, self.token)
        self.assertEqual(r.status_code, 400)
        self.assertIn("name", r.json().get("errors", {}))

    def test_patch_email_taken_by_other(self):
        self.register(phone="09120000009", email="taken@example.com")
        r = self.patch("/api/me/", {"email": "taken@example.com"}, self.token)
        self.assertEqual(r.status_code, 400)

    def test_password_set_and_change(self):
        # an account without a password (e.g. created via support) can set
        # one without supplying "current"
        u = User.objects.create_user(phone="09120000077", name="بی‌رمز")
        self.assertFalse(u.has_usable_password())
        data = self.login_otp("09120000077")
        t = data["token"]
        self.assertFalse(data["user"]["hasPassword"])
        r = self.post("/api/me/password/", {"password": "brandnew"}, t)
        self.assertEqual(r.status_code, 200, r.content)
        r = self.post("/api/auth/login/", {"identity": "09120000077", "password": "brandnew"})
        self.assertEqual(r.status_code, 200)
        # changing requires the correct current password
        r = self.post("/api/me/password/", {"password": "x2x2x2", "current": "wrong"}, t)
        self.assertEqual(r.status_code, 400)
        r = self.post("/api/me/password/", {"password": "x2x2x2", "current": "brandnew"}, t)
        self.assertEqual(r.status_code, 200)

    def test_notify_endpoint(self):
        r = self.post("/api/me/notify/", {"key": "paths"}, self.token)
        self.assertEqual(r.status_code, 200)
        r = self.post("/api/me/notify/", {"key": "paths"}, self.token)  # idempotent
        self.assertEqual(r.status_code, 200)

    def test_delete_me(self):
        r = self.delete("/api/me/", None, self.token)
        self.assertEqual(r.status_code, 200)
        self.assertFalse(User.objects.filter(email="t1@example.com").exists())
        r = self.get("/api/me/", self.token)
        self.assertEqual(r.status_code, 401)


# =====================================================================
# cart + coupon
# =====================================================================
class CartTests(ApiCase):
    def setUp(self):
        self.token, _ = self.register()

    def test_add_remove_clear(self):
        r = self.get("/api/cart/", self.token)
        self.assertEqual(r.json()["items"], [])
        r = self.post("/api/cart/", {"course_id": "php"}, self.token)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(len(r.json()["items"]), 1)
        r = self.post("/api/cart/", {"course_id": "nope"}, self.token)
        self.assertEqual(r.status_code, 400)
        r = self.delete("/api/cart/", {"course_id": "php"}, self.token)
        self.assertEqual(r.json()["items"], [])
        self.post("/api/cart/", {"course_id": "alpine"}, self.token)
        r = self.post("/api/cart/clear/", None, self.token)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.get("/api/cart/", self.token).json()["items"], [])

    def test_coupon_apply_and_remove(self):
        r = self.post("/api/coupon/", {"code": "SABZ50"}, self.token)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["coupon"]["percent"], 50)
        r = self.post("/api/coupon/", {"code": "NOPE"}, self.token)
        self.assertEqual(r.status_code, 400)
        r = self.delete("/api/coupon/", None, self.token)
        self.assertEqual(r.status_code, 200)
        self.assertIsNone(self.get("/api/coupon/", self.token).json()["coupon"])

    def test_cannot_add_owned_course(self):
        self.buy(self.token, "php")
        r = self.post("/api/cart/", {"course_id": "php"}, self.token)
        self.assertEqual(r.status_code, 400)


# =====================================================================
# orders + licenses
# =====================================================================
class OrderLicenseTests(ApiCase):
    def setUp(self):
        self.token, _ = self.register()

    def test_checkout_empty_cart(self):
        r = self.post("/api/orders/", {}, self.token)
        self.assertEqual(r.status_code, 400)

    def test_checkout_paid_creates_order_and_license(self):
        order = self.buy(self.token, "php")
        self.assertTrue(order["code"].startswith("SBZ-"))
        self.assertEqual(order["total"], Course.objects.get(id="php").price_num)
        self.assertEqual(len(order["items"]), 1)
        self.assertEqual(self.get("/api/cart/", self.token).json()["items"], [])

        r = self.get("/api/licenses/", self.token)
        lic = r.json()["licenses"]
        self.assertEqual(len(lic), 1)
        self.assertTrue(lic[0]["id"].startswith("LIC-"))
        self.assertEqual(lic[0]["course"], "php")
        self.assertEqual(lic[0]["status"], "active")

    def test_free_enroll_no_license(self):
        r = self.post("/api/enroll-free/", {"course_id": "css-free"}, self.token)
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.json()["order"]["total"], 0)
        self.assertEqual(self.get("/api/licenses/", self.token).json()["licenses"], [])
        # duplicate enrollment rejected
        r = self.post("/api/enroll-free/", {"course_id": "css-free"}, self.token)
        self.assertEqual(r.status_code, 400)

    def test_enroll_paid_course_rejected(self):
        r = self.post("/api/enroll-free/", {"course_id": "php"}, self.token)
        self.assertEqual(r.status_code, 400)

    def test_coupon_discount_applied(self):
        self.post("/api/cart/", {"course_id": "php"}, self.token)
        self.post("/api/coupon/", {"code": "SABZ50"}, self.token)
        r = self.post("/api/orders/", {}, self.token)
        order = r.json()["order"]
        full = Course.objects.get(id="php").price_num
        self.assertEqual(order["discount"], full // 2)
        self.assertEqual(order["total"], full - full // 2)

    def test_orders_listed(self):
        self.buy(self.token, "php")
        r = self.get("/api/orders/", self.token)
        self.assertEqual(len(r.json()["orders"]), 1)

    def test_license_one_per_course_even_after_two_orders(self):
        # (defensive: buy the same paid course twice via direct order items)
        order = self.buy(self.token, "php")
        from api.views import _create_order, item_snapshot
        snap = item_snapshot(Course.objects.get(id="php"))
        _create_order(User.objects.get(email="t1@example.com"), [snap])
        r = self.get("/api/licenses/", self.token)
        self.assertEqual(len(r.json()["licenses"]), 1)
        # the demo customer seeded by seed_catalog has its own order — count this user's
        self.assertEqual(Order.objects.filter(user__email="t1@example.com").count(), 2)

    def test_licenses_require_auth(self):
        r = self.get("/api/licenses/")
        self.assertEqual(r.status_code, 401)


# =====================================================================
# =====================================================================
# wallet (recharge goes through the payment gateway — see PaymentFlowTests)
# =====================================================================
class WalletTests(ApiCase):
    def setUp(self):
        self.token, _ = self.register()

    def test_topup_creates_pending_payment_without_crediting(self):
        """No balance may exist before the gateway verifies the payment."""
        r = self.post("/api/wallet/topup/", {"amount": 100000}, self.token)
        self.assertEqual(r.status_code, 201, r.content)
        data = r.json()
        self.assertEqual(data["payment"]["amount"], 100000)
        self.assertEqual(data["payment"]["status"], "pending")
        self.assertIn("redirect", data)
        # balance untouched until verification
        self.assertEqual(self.get("/api/wallet/", self.token).json()["balance"], 0)

    def test_topup_limits(self):
        r = self.post("/api/wallet/topup/", {"amount": 100}, self.token)
        self.assertEqual(r.status_code, 400)
        r = self.post("/api/wallet/topup/", {"amount": 99999999}, self.token)
        self.assertEqual(r.status_code, 400)
        r = self.post("/api/wallet/topup/", {"amount": "abc"}, self.token)
        self.assertEqual(r.status_code, 400)

    def test_wallet_payment_full_cycle_and_idempotency(self):
        r = self.post("/api/wallet/topup/", {"amount": 150000}, self.token)
        pay = r.json()["payment"]
        # wrong authority → rejected, no credit
        r = self.post(f"/api/payments/{pay['code']}/callback/", {"authority": "WRONG"}, self.token)
        self.assertEqual(r.status_code, 403)
        self.assertEqual(self.get("/api/wallet/", self.token).json()["balance"], 0)
        # correct authority → credited
        r = self.post(f"/api/payments/{pay['code']}/callback/",
                      {"authority": pay["authority"]}, self.token)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(self.get("/api/wallet/", self.token).json()["balance"], 150000)
        wallet = self.get("/api/wallet/", self.token).json()
        self.assertEqual(len(wallet["txs"]), 1)
        self.assertEqual(wallet["txs"][0]["kind"], "topup")
        # duplicate callback → same success, never a second credit
        r = self.post(f"/api/payments/{pay['code']}/callback/",
                      {"authority": pay["authority"]}, self.token)
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.json().get("already"))
        self.assertEqual(self.get("/api/wallet/", self.token).json()["balance"], 150000)

    def test_topup_cancel_credits_nothing(self):
        r = self.post("/api/wallet/topup/", {"amount": 80000}, self.token)
        pay = r.json()["payment"]
        r = self.post(f"/api/payments/{pay['code']}/cancel/", None, self.token)
        self.assertEqual(r.status_code, 200)
        r = self.post(f"/api/payments/{pay['code']}/callback/",
                      {"authority": pay["authority"]}, self.token)
        self.assertEqual(r.status_code, 400)   # canceled is not verifiable
        self.assertEqual(self.get("/api/wallet/", self.token).json()["balance"], 0)


# =====================================================================
# tickets
# =====================================================================
class TicketTests(ApiCase):
    def setUp(self):
        self.token, _ = self.register()

    def _new(self, **kw):
        body = {"subject": "مشکل در پخش ویدیو", "message": "ویدیوی جلسه دوم پخش نمی‌شود، خطای ۴۰۴ می‌دهد.",
                "dept": "tech", "prio": "high", "course": "php"}
        body.update(kw)
        return self.post("/api/tickets/", body, self.token)

    def test_create_and_validation(self):
        r = self._new()
        self.assertEqual(r.status_code, 201)
        tk = r.json()["ticket"]
        self.assertTrue(tk["id"].startswith("TK-"))
        self.assertEqual(tk["status"], "open")
        self.assertEqual(len(tk["messages"]), 1)
        r = self._new(subject="کمک")
        self.assertEqual(r.status_code, 400)
        self.assertIn("tsubject", r.json()["errors"])

    def test_reply_close_reopen_delete(self):
        tk = self._new().json()["ticket"]
        r = self.post(f"/api/tickets/{tk['id']}/reply/", {"text": "پیام دوم"}, self.token)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(len(r.json()["ticket"]["messages"]), 2)
        r = self.post(f"/api/tickets/{tk['id']}/close/", None, self.token)
        self.assertEqual(r.json()["ticket"]["status"], "closed")
        r = self.post(f"/api/tickets/{tk['id']}/reopen/", None, self.token)
        self.assertEqual(r.json()["ticket"]["status"], "open")
        r = self.post(f"/api/tickets/{tk['id']}/delete/", None, self.token)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.get("/api/tickets/", self.token).json()["tickets"], [])

    def test_foreign_ticket_not_accessible(self):
        tk = self._new().json()["ticket"]
        other, _ = self.register(phone="09120000042", email="t42@example.com")
        r = self.post(f"/api/tickets/{tk['id']}/reply/", {"text": "hack"}, other)
        self.assertEqual(r.status_code, 404)


# =====================================================================
# questions
# =====================================================================
class QuestionTests(ApiCase):
    def setUp(self):
        self.token, _ = self.register()

    def test_create_list_delete(self):
        r = self.post("/api/questions/", {"course": "php", "title": "چرا این خطا رخ می‌دهد؟",
                                          "text": "در جلسه سوم با اجرای کد به خطای typeerror می‌رسم."}, self.token)
        self.assertEqual(r.status_code, 201)
        q = r.json()["question"]
        self.assertTrue(q["id"].startswith("Q-"))
        r = self.post("/api/questions/", {"course": "php", "title": "کم", "text": "کم"}, self.token)
        self.assertEqual(r.status_code, 400)
        r = self.get("/api/questions/", self.token)
        self.assertEqual(len(r.json()["questions"]), 1)
        r = self.post(f"/api/questions/{q['id']}/delete/", None, self.token)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.get("/api/questions/", self.token).json()["questions"], [])


# =====================================================================
# likes + comments
# =====================================================================
class SocialTests(ApiCase):
    def setUp(self):
        self.token, _ = self.register()

    def test_like_toggle_updates_counter(self):
        before = Course.objects.get(id="php").likes
        r = self.post("/api/likes/", {"course_id": "php", "liked": True}, self.token)
        self.assertEqual(r.json()["likes"], before + 1)
        r = self.post("/api/likes/", {"course_id": "php", "liked": False}, self.token)
        self.assertEqual(r.json()["likes"], before)
        self.assertEqual(self.get("/api/likes/", self.token).json()["ids"], [])

    def test_comments_public_read_auth_write(self):
        r = self.get("/api/courses/php/comments/")
        self.assertEqual(r.status_code, 200)
        seed_count = len(r.json()["comments"])
        self.assertGreaterEqual(seed_count, 0)
        r = self.post("/api/courses/php/comments/", {"text": "نظر من"}, None)
        self.assertEqual(r.status_code, 401)
        r = self.post("/api/courses/php/comments/", {"text": "دوره فوق‌العاده‌ای بود."}, self.token)
        self.assertEqual(r.status_code, 201)
        self.assertEqual(len(r.json()["comments"]), seed_count + 1)
        r = self.post("/api/courses/php/comments/", {"text": "کم"}, self.token)
        self.assertEqual(r.status_code, 400)


# =====================================================================
# admin — user management (staff only; frontend admin.html)
# =====================================================================
class AdminTests(ApiCase):
    def setUp(self):
        self.token, self.user = self.register()
        # the seeded site admin (created by seed_catalog)
        r = self.post("/api/auth/login/", {"identity": "09120000000", "password": "admin123"})
        self.assertEqual(r.status_code, 200, r.content)
        self.admin_token = r.json()["token"]

    def test_admin_endpoints_require_token(self):
        for path in ["/api/admin/stats/", "/api/admin/users/", "/api/admin/messages/"]:
            self.assertEqual(self.get(path).status_code, 401, path)

    def test_admin_endpoints_forbid_normal_user(self):
        for path in ["/api/admin/stats/", "/api/admin/users/", "/api/admin/messages/"]:
            self.assertEqual(self.get(path, self.token).status_code, 403, path)
        r = self.patch("/api/admin/users/1/", {"name": "هک"}, self.token)
        self.assertEqual(r.status_code, 403)

    def test_flags_in_register_response(self):
        self.assertFalse(self.user["isStaff"])
        self.assertTrue(self.user["isActive"])

    def test_staff_sees_stats_users_and_detail(self):
        r = self.get("/api/admin/stats/", self.admin_token)
        self.assertEqual(r.status_code, 200)
        st = r.json()["stats"]
        self.assertGreaterEqual(st["users"], 2)
        self.assertGreaterEqual(st["staff"], 1)
        r = self.get("/api/admin/users/", self.admin_token)
        rows = r.json()["users"]
        mine = [u for u in rows if u["email"] == "t1@example.com"][0]
        self.assertEqual(mine["name"], "کاربر تست")
        self.assertFalse(mine["isStaff"])
        r = self.get("/api/admin/users/%d/" % mine["id"], self.admin_token)
        self.assertEqual(r.status_code, 200)
        self.assertIn("orders", r.json())
        self.assertIn("txs", r.json())

    def test_admin_patch_profile_wallet_and_errors(self):
        rows = self.get("/api/admin/users/", self.admin_token).json()["users"]
        uid = [u for u in rows if u["email"] == "t1@example.com"][0]["id"]
        r = self.patch("/api/admin/users/%d/" % uid,
                       {"name": "نام جدید", "email": "new@example.com",
                        "avatarColor": 3, "bio": "بیوی جدید", "walletDelta": 250000,
                        "walletNote": "هدیه مدیر"}, self.admin_token)
        self.assertEqual(r.status_code, 200, r.content)
        u = r.json()["user"]
        self.assertEqual(u["name"], "نام جدید")
        self.assertEqual(u["balance"], 250000)
        # detail shows the adjustment tx with its note
        d = self.get("/api/admin/users/%d/" % uid, self.admin_token).json()
        self.assertEqual(d["txs"][0]["kind"], "adjust")
        self.assertEqual(d["txs"][0]["note"], "هدیه مدیر")
        # validation errors
        r = self.patch("/api/admin/users/%d/" % uid, {"name": "کم"}, self.admin_token)
        self.assertEqual(r.status_code, 400)
        self.assertIn("name", r.json()["errors"])
        r = self.patch("/api/admin/users/%d/" % uid, {"email": "bad"}, self.admin_token)
        self.assertEqual(r.status_code, 400)
        # duplicate email — new@example.com now belongs to uid1
        self.register(phone="09120000002", email="taken@example.com")
        rows = self.get("/api/admin/users/", self.admin_token).json()["users"]
        uid2 = [u for u in rows if u["email"] == "taken@example.com"][0]["id"]
        r = self.patch("/api/admin/users/%d/" % uid2, {"email": "new@example.com"}, self.admin_token)
        self.assertEqual(r.status_code, 400)
        self.assertIn("email", r.json()["errors"])
        # own email (no change) is allowed
        r = self.patch("/api/admin/users/%d/" % uid, {"email": "new@example.com"}, self.admin_token)
        self.assertEqual(r.status_code, 200)
        # negative wallet beyond balance
        r = self.patch("/api/admin/users/%d/" % uid2, {"walletDelta": -10}, self.admin_token)
        self.assertEqual(r.status_code, 400)

    def test_admin_set_password_and_user_login(self):
        rows = self.get("/api/admin/users/", self.admin_token).json()["users"]
        uid = [u for u in rows if u["email"] == "t1@example.com"][0]["id"]
        r = self.patch("/api/admin/users/%d/" % uid, {"password": "abc"}, self.admin_token)
        self.assertEqual(r.status_code, 400)
        r = self.patch("/api/admin/users/%d/" % uid, {"password": "newpass9"}, self.admin_token)
        self.assertEqual(r.status_code, 200)
        r = self.post("/api/auth/login/", {"identity": "t1@example.com", "password": "newpass9"})
        self.assertEqual(r.status_code, 200)

    def test_ban_blocks_sessions_and_login_then_unban(self):
        rows = self.get("/api/admin/users/", self.admin_token).json()["users"]
        uid = [u for u in rows if u["email"] == "t1@example.com"][0]["id"]
        r = self.patch("/api/admin/users/%d/" % uid, {"isActive": False}, self.admin_token)
        self.assertEqual(r.status_code, 200)
        # old token is dead
        self.assertEqual(self.get("/api/me/", self.token).status_code, 401)
        # password + OTP login refused
        r = self.post("/api/auth/login/", {"identity": "t1@example.com", "password": "secret1"})
        self.assertEqual(r.status_code, 400)
        self.assertIn("مسدود", r.json()["error"])
        r = self.post("/api/auth/request-code/", {"identity": "t1@example.com", "purpose": "login"})
        self.assertEqual(r.status_code, 400)
        self.assertIn("مسدود", r.json()["error"])
        # unban → login works again
        self.patch("/api/admin/users/%d/" % uid, {"isActive": True}, self.admin_token)
        r = self.post("/api/auth/login/", {"identity": "t1@example.com", "password": "secret1"})
        self.assertEqual(r.status_code, 200)

    def test_admin_self_protection(self):
        rows = self.get("/api/admin/users/", self.admin_token).json()["users"]
        me = [u for u in rows if u["phone"] == "09120000000"][0]
        r = self.patch("/api/admin/users/%d/" % me["id"], {"isStaff": False}, self.admin_token)
        self.assertEqual(r.status_code, 400)
        r = self.patch("/api/admin/users/%d/" % me["id"], {"isActive": False}, self.admin_token)
        self.assertEqual(r.status_code, 400)
        r = self.delete("/api/admin/users/%d/" % me["id"], None, self.admin_token)
        self.assertEqual(r.status_code, 400)

    def test_admin_delete_cascades(self):
        self.buy(self.token)                      # order + license + txs
        self.post("/api/tickets/", {"subject": "مشکل", "dept": "tech", "prio": "high", "text": "سلام"}, self.token)
        self.post("/api/questions/", {"course": "php", "title": "سوال", "text": "متن سوال"}, self.token)
        rows = self.get("/api/admin/users/", self.admin_token).json()["users"]
        uid = [u for u in rows if u["email"] == "t1@example.com"][0]["id"]
        r = self.delete("/api/admin/users/%d/" % uid, None, self.admin_token)
        self.assertEqual(r.status_code, 200)
        rows = self.get("/api/admin/users/", self.admin_token).json()["users"]
        self.assertFalse([u for u in rows if u["id"] == uid])
        self.assertEqual(Order.objects.filter(user_id=uid).count(), 0)
        self.assertEqual(License.objects.filter(user_id=uid).count(), 0)

    def test_messages_list_mark_done_delete(self):
        r = self.post("/api/contact/", {"name": "علی", "email": "a@b.co", "kind": "support",
                                        "subject": "موضوع", "message": "سلام، لطفاً سفارش من را بررسی کنید."})
        self.assertEqual(r.status_code, 201, r.content)
        r = self.get("/api/admin/messages/", self.admin_token)
        msgs = r.json()["messages"]
        mid = msgs[0]["id"]
        self.assertFalse(msgs[0]["done"])
        r = self.patch("/api/admin/messages/%d/" % mid, {"done": True}, self.admin_token)
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.json()["done"])
        r = self.delete("/api/admin/messages/%d/" % mid, None, self.admin_token)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(len(self.get("/api/admin/messages/", self.admin_token).json()["messages"]), 0)


# =====================================================================
# rate limiting (P0 security)
# =====================================================================
class ThrottleTests(ApiCase):
    def setUp(self):
        super().setUp()
        from django.conf import settings
        from django.core.cache import cache
        settings.THROTTLE_DISABLED = False
        cache.clear()
        self.addCleanup(lambda: setattr(settings, "THROTTLE_DISABLED", True))
        self.addCleanup(cache.clear)

    def test_request_code_rate_limited_per_identity(self):
        for _ in range(5):
            r = self.post("/api/auth/request-code/", {"identity": "rl@example.com", "purpose": "register"})
            self.assertEqual(r.status_code, 200, r.content)
        r = self.post("/api/auth/request-code/", {"identity": "rl@example.com", "purpose": "register"})
        self.assertEqual(r.status_code, 429)

    def test_contact_rate_limited_per_ip(self):
        body = {"name": "کاربر ریست", "email": "c@example.com", "kind": "support",
                "subject": "سلام", "message": "متن پیام تست"}
        for _ in range(5):
            r = self.post("/api/contact/", body)
            self.assertEqual(r.status_code, 201, r.content)
        r = self.post("/api/contact/", body)
        self.assertEqual(r.status_code, 429)

    def test_disabled_throttle_allows_unlimited(self):
        from django.conf import settings
        settings.THROTTLE_DISABLED = True
        for _ in range(8):
            r = self.post("/api/auth/request-code/", {"identity": "rl2@example.com", "purpose": "register"})
            self.assertEqual(r.status_code, 200)


# =====================================================================
# payment flow — sandbox gateway (P1)
# =====================================================================
class PaymentFlowTests(ApiCase):
    def setUp(self):
        self.token, self.user = self.register()

    def _online_order(self, course_id="php"):
        self.post("/api/cart/", {"course_id": course_id}, self.token)
        r = self.post("/api/orders/", {"pay": "online"}, self.token)
        self.assertEqual(r.status_code, 201, r.content)
        return r.json()["order"]

    def test_online_order_is_pending_without_license(self):
        order = self._online_order()
        self.assertEqual(order["status"], "pending")
        r = self.get("/api/licenses/", self.token)
        self.assertEqual(len(r.json()["licenses"]), 0)

    def test_full_sandbox_payment_flow(self):
        order = self._online_order()
        r = self.post("/api/payments/", {"order": order["code"]}, self.token)
        self.assertEqual(r.status_code, 201, r.content)
        pay = r.json()["payment"]
        self.assertEqual(pay["status"], "pending")
        self.assertTrue(pay["authority"].startswith("SBX-"))
        self.assertEqual(r.json()["redirect"], "pay-sandbox.html?pay=" + pay["code"])

        # wrong authority must fail hard
        r = self.post(f"/api/payments/{pay['code']}/callback/",
                      {"authority": "SBX-wrong"}, self.token)
        self.assertEqual(r.status_code, 403)

        # correct gateway callback → paid + license issued + order paid
        r = self.post(f"/api/payments/{pay['code']}/callback/",
                      {"authority": pay["authority"]}, self.token)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["payment"]["status"], "paid")
        self.assertEqual(r.json()["order"]["status"], "paid")
        self.assertTrue(r.json()["payment"]["ref"])
        r = self.get("/api/licenses/", self.token)
        self.assertEqual(len(r.json()["licenses"]), 1)

        # duplicate callback is idempotent — no second license, no error
        r = self.post(f"/api/payments/{pay['code']}/callback/",
                      {"authority": pay["authority"]}, self.token)
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.json()["already"])
        r = self.get("/api/licenses/", self.token)
        self.assertEqual(len(r.json()["licenses"]), 1)

    def test_cancel_payment_keeps_order_pending(self):
        order = self._online_order()
        r = self.post("/api/payments/", {"order": order["code"]}, self.token)
        pay = r.json()["payment"]
        r = self.post(f"/api/payments/{pay['code']}/cancel/", {}, self.token)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["payment"]["status"], "canceled")
        r = self.get("/api/orders/", self.token)
        self.assertEqual(r.json()["orders"][0]["status"], "pending")
        # cancel twice must fail
        r = self.post(f"/api/payments/{pay['code']}/cancel/", {}, self.token)
        self.assertEqual(r.status_code, 400)

    def test_payment_init_idempotent_reuses_attempt(self):
        order = self._online_order()
        r1 = self.post("/api/payments/", {"order": order["code"]}, self.token)
        code1 = r1.json()["payment"]["code"]
        r2 = self.post("/api/payments/", {"order": order["code"]}, self.token)
        self.assertEqual(r2.status_code, 201)
        self.assertEqual(r2.json()["payment"]["code"], code1)

    def test_cannot_pay_someone_elses_order(self):
        order = self._online_order()
        other_token, _ = self.register(email="p2@example.com")
        r = self.post("/api/payments/", {"order": order["code"]}, other_token)
        self.assertEqual(r.status_code, 404)
        r = self.post(f"/api/payments/PAY-00001/callback/", {"authority": "x"}, other_token)
        self.assertEqual(r.status_code, 404)

    def test_direct_order_flow_still_fulfills_immediately(self):
        """The legacy cash flow (no gateway) is unchanged."""
        self.buy(self.token, "php")
        r = self.get("/api/orders/", self.token)
        self.assertEqual(r.json()["orders"][0]["status"], "paid")
        r = self.get("/api/licenses/", self.token)
        self.assertEqual(len(r.json()["licenses"]), 1)


# =====================================================================
# admin — tickets / coupons / courses / activity log (P2)
# =====================================================================
class AdminManageTests(ApiCase):
    def setUp(self):
        self.token, self.user = self.register()
        r = self.post("/api/auth/login/", {"identity": "09120000000", "password": "admin123"})
        self.admin_token = r.json()["token"]

    def _mk_ticket(self):
        r = self.post("/api/tickets/", {"subject": "سرور کند است", "dept": "tech",
                                        "prio": "high", "message": "صفحه‌های سایت خیلی دیر باز می‌شوند؛ لطفاً بررسی کنید."}, self.token)
        self.assertEqual(r.status_code, 201, r.content)
        return r.json()["ticket"]

    def test_admin_ticket_list_reply_close(self):
        t = self._mk_ticket()
        r = self.get("/api/admin/tickets/", self.admin_token)
        self.assertEqual(r.status_code, 200)
        self.assertIn(t["id"], [x["code"] for x in r.json()["tickets"]])
        # normal user is forbidden
        self.assertEqual(self.get("/api/admin/tickets/", self.token).status_code, 403)

        r = self.get(f"/api/admin/tickets/{t['id']}/", self.admin_token)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(len(r.json()["ticket"]["messages"]), 1)

        r = self.post(f"/api/admin/tickets/{t['id']}/reply/",
                      {"text": "مشکل بررسی و برطرف شد."}, self.admin_token)
        self.assertEqual(r.status_code, 200, r.content)
        r = self.get(f"/api/admin/tickets/{t['id']}/", self.admin_token)
        msgs = r.json()["ticket"]["messages"]
        self.assertEqual(len(msgs), 2)
        self.assertTrue(msgs[-1]["isSupport"])

        r = self.post(f"/api/admin/tickets/{t['id']}/close/", {}, self.admin_token)
        self.assertEqual(r.json()["status"], "closed")
        r = self.post(f"/api/admin/tickets/{t['id']}/reopen/", {}, self.admin_token)
        self.assertEqual(r.json()["status"], "open")

    def test_admin_coupon_crud(self):
        r = self.post("/api/admin/coupons/", {"code": "NOWRUZ", "percent": 30}, self.admin_token)
        self.assertEqual(r.status_code, 201, r.content)
        # invalid codes/percent rejected
        self.assertEqual(self.post("/api/admin/coupons/", {"code": "ab", "percent": 30}, self.admin_token).status_code, 400)
        self.assertEqual(self.post("/api/admin/coupons/", {"code": "WINTER", "percent": 150}, self.admin_token).status_code, 400)
        self.assertEqual(self.post("/api/admin/coupons/", {"code": "NOWRUZ", "percent": 40}, self.admin_token).status_code, 400)
        # works in the shop
        r = self.post("/api/coupon/", {"code": "NOWRUZ"}, self.token)
        self.assertEqual(r.json()["coupon"]["percent"], 30)
        # toggle + delete by admin
        r = self.patch("/api/admin/coupons/NOWRUZ/", {"active": False}, self.admin_token)
        self.assertEqual(r.status_code, 200, r.content)
        r = self.post("/api/coupon/", {"code": "NOWRUZ"}, self.token)
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.delete("/api/admin/coupons/NOWRUZ/", None, self.admin_token).status_code, 200)
        self.assertEqual(self.post("/api/coupon/", {"code": "NOWRUZ"}, self.token).status_code, 400)
        # forbidden for normal users
        self.assertEqual(self.get("/api/admin/coupons/", self.token).status_code, 403)

    def test_admin_course_list_and_status_toggle(self):
        r = self.get("/api/admin/courses/", self.admin_token)
        self.assertEqual(r.status_code, 200)
        rows = r.json()["courses"]
        self.assertTrue(len(rows) >= 20)
        cid = rows[0]["id"]
        r = self.patch(f"/api/admin/courses/{cid}/", {"status": "soon"}, self.admin_token)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["course"]["status"], "soon")
        r = self.patch(f"/api/admin/courses/{cid}/", {"offNum": 40}, self.admin_token)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["course"]["off"], "۴۰٪")
        r = self.patch(f"/api/admin/courses/{cid}/", {"status": ""}, self.admin_token)
        self.assertEqual(r.json()["course"]["status"], "")
        # invalid values rejected
        self.assertEqual(self.patch(f"/api/admin/courses/{cid}/", {"status": "xyz"}, self.admin_token).status_code, 400)
        self.assertEqual(self.patch(f"/api/admin/courses/{cid}/", {"offNum": 120}, self.admin_token).status_code, 400)
        self.assertEqual(self.get("/api/admin/courses/", self.token).status_code, 403)

    def test_admin_activity_log_records_actions(self):
        r = self.post("/api/admin/coupons/", {"code": "LOGTST", "percent": 10}, self.admin_token)
        self.assertEqual(r.status_code, 201)
        self.patch("/api/admin/users/2/", {"isActive": False}, self.admin_token)
        r = self.get("/api/admin/log/", self.admin_token)
        self.assertEqual(r.status_code, 200)
        actions = [x["action"] for x in r.json()["log"]]
        self.assertIn("coupon-create", actions)
        self.assertIn("user-ban", actions)
        self.assertEqual(self.get("/api/admin/log/", self.token).status_code, 403)
        # restore the account so other tests are unaffected
        self.patch("/api/admin/users/2/", {"isActive": True}, self.admin_token)


# =====================================================================
# email notifications (P2) — locmem backend, no SMTP credentials needed
# =====================================================================
class EmailTests(ApiCase):
    def setUp(self):
        self.token, self.user = self.register()
        r = self.post("/api/auth/login/", {"identity": "09120000000", "password": "admin123"})
        self.admin_token = r.json()["token"]
        self._ctx = _os(EMAIL_NOTIFICATIONS=True, ADMIN_EMAIL="boss@sabzlearn.local",
                        EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
        self._ctx.enable()

    def tearDown(self):
        self._ctx.disable()
        super().tearDown()

    def _outbox(self):
        from django.core import mail
        return mail.outbox

    def test_support_reply_notifies_ticket_owner(self):
        r = self.post("/api/tickets/", {"subject": "سوال درباره دوره", "dept": "edu",
                                        "prio": "mid", "message": "سرفصل‌ها و جلسات دوره را از کجا ببینم؟"}, self.token)
        code = r.json()["ticket"]["id"]
        r = self.post(f"/api/admin/tickets/{code}/reply/", {"text": "پاسخ پشتیبانی"}, self.admin_token)
        self.assertEqual(r.status_code, 200, r.content)
        subjects = [m.subject for m in self._outbox()]
        self.assertTrue(any(code in s for s in subjects), subjects)

    def test_purchase_receipt_after_payment(self):
        self.post("/api/cart/", {"course_id": "php"}, self.token)
        r = self.post("/api/orders/", {"pay": "online"}, self.token)
        order = r.json()["order"]
        r = self.post("/api/payments/", {"order": order["code"]}, self.token)
        pay = r.json()["payment"]
        self.post(f"/api/payments/{pay['code']}/callback/", {"authority": pay["authority"]}, self.token)
        subjects = [m.subject for m in self._outbox()]
        self.assertTrue(any(order["code"] in s for s in subjects), subjects)

    def test_contact_notifies_admin(self):
        self.post("/api/contact/", {"name": "کاربر فرم", "email": "f@example.com",
                                    "kind": "support", "subject": "پیشنهاد",
                                    "message": "متن پیشنهاد"})
        subjects = [m.subject for m in self._outbox()]
        self.assertTrue(any("پیشنهاد" in s for s in subjects), subjects)

    def test_notifications_off_by_default(self):
        with _os(EMAIL_NOTIFICATIONS=False):
            self.post("/api/contact/", {"name": "کاربر فرم", "email": "g@example.com",
                                    "kind": "support", "subject": "بدون ایمیل",
                                    "message": "متن"})
        self.assertEqual(len(self._outbox()), 0)


# =====================================================================
# performance guard (P3) — catalog must stay a bounded number of queries
# =====================================================================
class PerfTests(ApiCase):
    def test_catalog_query_count_is_bounded(self):
        self.post("/api/auth/request-code/", {"identity": "perf@example.com", "purpose": "register"})
        # select_related(teacher, cat) keeps this at ~3 queries
        with self.assertNumQueries(num=3):
            r = self.get("/api/catalog/")
            self.assertEqual(r.status_code, 200)


# =====================================================================
# pending orders — paid-only ownership + user cancel (regression P1)
# =====================================================================
class PendingOrderTests(ApiCase):
    """A pending (awaiting payment) order must NOT mark its courses as
    owned: the buy button stays, the course is re-buyable after cancel,
    and a double simultaneous purchase is blocked."""

    def setUp(self):
        self.token, _ = self.register()

    def _pending_order(self, course_id="php"):
        self.post("/api/cart/", {"course_id": course_id}, self.token)
        r = self.post("/api/orders/", {"pay": "online"}, self.token)
        self.assertEqual(r.status_code, 201, r.content)
        return r.json()["order"]

    def test_pending_order_issues_no_license_and_no_ownership(self):
        order = self._pending_order()
        self.assertEqual(order["status"], "pending")
        self.assertEqual(self.get("/api/licenses/", self.token).json()["licenses"], [])
        # adding the same course to the cart is blocked with the pending message
        r = self.post("/api/cart/", {"course_id": "php"}, self.token)
        self.assertEqual(r.status_code, 400)
        self.assertIn("در انتظار پرداخت", r.json()["error"])
        # a DIFFERENT course still goes through the whole legacy flow fine
        r = self.post("/api/cart/", {"course_id": "alpine"}, self.token)
        self.assertEqual(r.status_code, 200, r.content)
        r = self.post("/api/orders/", {}, self.token)
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(len(self.get("/api/licenses/", self.token).json()["licenses"]), 1)

    def test_cancel_pending_order_releases_the_course(self):
        order = self._pending_order()
        # an open payment attempt exists before the cancel
        r = self.post("/api/payments/", {"order": order["code"]}, self.token)
        self.assertEqual(r.status_code, 201, r.content)
        r = self.post(f"/api/orders/{order['code']}/cancel/", {}, self.token)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["order"]["status"], "canceled")
        # the open payment attempt was canceled with the order
        r = self.get("/api/payments/", self.token)
        self.assertEqual(r.json()["payments"][0]["status"], "canceled")
        # the course is buyable again — full legacy flow works
        r = self.post("/api/cart/", {"course_id": "php"}, self.token)
        self.assertEqual(r.status_code, 200, r.content)
        r = self.post("/api/orders/", {}, self.token)
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(len(self.get("/api/licenses/", self.token).json()["licenses"]), 1)

    def test_cancel_rules(self):
        order = self._pending_order()
        # paid orders can not be canceled
        self.buy(self.token, "alpine")
        paid_code = self.get("/api/orders/", self.token).json()["orders"][0]["code"]
        r = self.post(f"/api/orders/{paid_code}/cancel/", {}, self.token)
        self.assertEqual(r.status_code, 400)
        # double cancel rejected
        self.post(f"/api/orders/{order['code']}/cancel/", {}, self.token)
        r = self.post(f"/api/orders/{order['code']}/cancel/", {}, self.token)
        self.assertEqual(r.status_code, 400)
        # someone else's order → 404
        other, _ = self.register(email="po2@example.com")
        r = self.post(f"/api/orders/{order['code']}/cancel/", {}, other)
        self.assertEqual(r.status_code, 404)
        # cancel needs a login
        r = self.post(f"/api/orders/{order['code']}/cancel/", {})
        self.assertEqual(r.status_code, 401)


# =====================================================================
# payment resume — re-init an existing pending attempt (wallet included)
# =====================================================================
class PaymentResumeTests(ApiCase):
    def setUp(self):
        self.token, _ = self.register()

    def test_resume_pending_payment_by_code(self):
        r = self.post("/api/wallet/topup/", {"amount": 120000}, self.token)
        pay = r.json()["payment"]
        r2 = self.post("/api/payments/", {"payment": pay["code"]}, self.token)
        self.assertEqual(r2.status_code, 201, r2.content)
        self.assertEqual(r2.json()["payment"]["code"], pay["code"])
        self.assertTrue(r2.json()["payment"]["authority"].startswith("SBX-"))
        self.assertIn("redirect", r2.json())

    def test_resume_rejects_canceled_and_foreign(self):
        r = self.post("/api/wallet/topup/", {"amount": 120000}, self.token)
        pay = r.json()["payment"]
        self.post(f"/api/payments/{pay['code']}/cancel/", {}, self.token)
        r = self.post("/api/payments/", {"payment": pay["code"]}, self.token)
        self.assertEqual(r.status_code, 400)
        other, _ = self.register(email="pr2@example.com")
        r = self.post("/api/wallet/topup/", {"amount": 120000}, other)
        pay2 = r.json()["payment"]
        r = self.post("/api/payments/", {"payment": pay2["code"]}, self.token)
        self.assertEqual(r.status_code, 404)


# =====================================================================
# admin — order management (P2)
# =====================================================================
class AdminOrdersTests(ApiCase):
    def setUp(self):
        self.token, self.user = self.register()
        r = self.post("/api/auth/login/", {"identity": "09120000000", "password": "admin123"})
        self.admin_token = r.json()["token"]

    def _pending_order(self, course_id="php"):
        self.post("/api/cart/", {"course_id": course_id}, self.token)
        r = self.post("/api/orders/", {"pay": "online"}, self.token)
        self.assertEqual(r.status_code, 201, r.content)
        return r.json()["order"]

    def test_staff_lists_and_filters_orders(self):
        order = self._pending_order()
        r = self.get("/api/admin/orders/", self.admin_token)
        self.assertEqual(r.status_code, 200)
        codes = [x["code"] for x in r.json()["orders"]]
        self.assertIn(order["code"], codes)
        r = self.get("/api/admin/orders/?status=pending&q=" + order["code"], self.admin_token)
        self.assertEqual([x["code"] for x in r.json()["orders"]], [order["code"]])
        # normal user forbidden
        self.assertEqual(self.get("/api/admin/orders/", self.token).status_code, 403)

    def test_mark_paid_fulfills_licenses_and_logs(self):
        order = self._pending_order()
        r = self.patch(f"/api/admin/orders/{order['code']}/", {"action": "mark-paid"}, self.admin_token)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["order"]["status"], "paid")
        # licenses issued, order paid, action logged
        self.assertEqual(len(self.get("/api/licenses/", self.token).json()["licenses"]), 1)
        self.assertEqual(self.get("/api/admin/log/", self.admin_token).json()["log"][0]["action"],
                         "order-paid")
        # paying an already-paid order fails
        r = self.patch(f"/api/admin/orders/{order['code']}/", {"action": "mark-paid"}, self.admin_token)
        self.assertEqual(r.status_code, 400)

    def test_staff_cancel_pending_order(self):
        order = self._pending_order()
        self.post("/api/payments/", {"order": order["code"]}, self.token)
        r = self.patch(f"/api/admin/orders/{order['code']}/", {"action": "cancel"}, self.admin_token)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["order"]["status"], "canceled")
        r = self.get("/api/payments/", self.token)
        self.assertEqual(r.json()["payments"][0]["status"], "canceled")
        # invalid action rejected
        order2 = self._pending_order()
        r = self.patch(f"/api/admin/orders/{order2['code']}/", {"action": "nope"}, self.admin_token)
        self.assertEqual(r.status_code, 400)

    def test_order_detail_shows_items_and_payments(self):
        order = self._pending_order()
        self.post("/api/payments/", {"order": order["code"]}, self.token)
        r = self.get(f"/api/admin/orders/{order['code']}/", self.admin_token)
        self.assertEqual(r.status_code, 200)
        body = r.json()["order"]
        self.assertEqual(len(body["items"]), 1)
        self.assertEqual(len(body["payments"]), 1)


# =====================================================================
# CORS — origin allowlist (production hardening)
# =====================================================================
class CorsTests(ApiCase):
    def test_dev_mode_reflects_any_origin(self):
        from django.test import Client

        c = Client()
        r = c.get("/api/ping/", HTTP_ORIGIN="https://any-site.example")
        self.assertEqual(r["Access-Control-Allow-Origin"], "https://any-site.example")

    def test_allowlist_blocks_unknown_origins(self):
        from django.test import Client

        with _os(CORS_ALLOW_ORIGINS=["https://app.example.com"]):
            c = Client()
            r = c.get("/api/ping/", HTTP_ORIGIN="https://app.example.com")
            self.assertEqual(r["Access-Control-Allow-Origin"], "https://app.example.com")
            r = c.get("/api/ping/", HTTP_ORIGIN="https://evil.example.net")
            self.assertNotIn("Access-Control-Allow-Origin", r)
            # preflight for a blocked origin carries no ACAO either
            r = c.options("/api/ping/", HTTP_ORIGIN="https://evil.example.net",
                          HTTP_ACCESS_CONTROL_REQUEST_METHOD="POST")
            self.assertEqual(r.status_code, 204)
            self.assertNotIn("Access-Control-Allow-Origin", r)
            # same-origin (no Origin header) is unaffected
            r = c.get("/api/ping/")
            self.assertEqual(r.status_code, 200)
            self.assertNotIn("Access-Control-Allow-Origin", r)


class AdminAuthTests(ApiCase):
    """Dedicated admin auth (HttpOnly cookie session) for the secret admin page."""

    def setUp(self):
        r = self.post("/api/auth/login/", {"identity": "09120000000", "password": "admin123"})
        self.admin_token = r.json()["token"]
        self.token, self.user = self.register()

    def _login(self, ident="PIXEL", password="ranch.240F"):
        return self.post("/api/admin-auth/login/", {"id": ident, "password": password})

    def test_login_success_sets_httponly_strict_cookie(self):
        r = self._login()
        self.assertEqual(r.status_code, 200, r.content)
        self.assertTrue(r.json()["ok"])
        self.assertEqual(r.json()["name"], "PIXEL")
        c = r.cookies["sabz_admin_sess"]
        self.assertTrue(c.value)
        self.assertTrue(c["httponly"])
        self.assertEqual(c["samesite"], "Strict")
        self.assertLessEqual(int(c["max-age"]), 3600)

    def test_login_accepts_email_id_and_rejects_wrong_password(self):
        r = self._login(ident="pixel@sabzlearn.ir")
        self.assertEqual(r.status_code, 200, r.content)
        r = self._login(password="nope")
        self.assertEqual(r.status_code, 401)
        self.assertIn("اشتباه", r.json()["error"])

    def test_non_staff_identity_cannot_login(self):
        r = self._login(ident="t1@example.com", password="secret1")
        self.assertEqual(r.status_code, 401)
        self.assertIn("اشتباه", r.json()["error"])

    def test_admin_endpoints_reject_cookie_without_custom_header(self):
        r = self._login()
        sid = r.cookies["sabz_admin_sess"].value
        resp = self.client.get("/api/admin/stats/", HTTP_COOKIE=f"sabz_admin_sess={sid}",
                               HTTP_X_SABZ_ADMIN="1")
        self.assertEqual(resp.status_code, 200, resp.content)
        # the same cookie without X-Sabz-Admin is rejected (CSRF defense)
        resp = self.client.get("/api/admin/stats/", HTTP_COOKIE=f"sabz_admin_sess={sid}")
        self.assertEqual(resp.status_code, 401)

    def test_me_and_logout_cycle(self):
        r = self._login()
        sid = r.cookies["sabz_admin_sess"].value
        me = self.client.get("/api/admin-auth/me/", HTTP_COOKIE=f"sabz_admin_sess={sid}",
                             HTTP_X_SABZ_ADMIN="1")
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.json()["name"], "PIXEL")
        out = self.client.post("/api/admin-auth/logout/", HTTP_COOKIE=f"sabz_admin_sess={sid}",
                               HTTP_X_SABZ_ADMIN="1")
        self.assertEqual(out.status_code, 200)
        me2 = self.client.get("/api/admin-auth/me/", HTTP_COOKIE=f"sabz_admin_sess={sid}",
                              HTTP_X_SABZ_ADMIN="1")
        self.assertEqual(me2.status_code, 401)

    def test_comment_moderation(self):
        from api.models import Comment
        r = self._login()
        sid = r.cookies["sabz_admin_sess"].value
        auth = {"HTTP_COOKIE": f"sabz_admin_sess={sid}", "HTTP_X_SABZ_ADMIN": "1"}

        list_r = self.client.get("/api/admin/comments/", **auth)
        self.assertEqual(list_r.status_code, 200, list_r.content)
        rows = list_r.json()["comments"]
        self.assertTrue(rows)
        cid = rows[0]["id"]

        # hide → the public course feed must drop it
        r2 = self.client.patch(f"/api/admin/comments/{cid}/", data='{"approved": false}',
                               content_type="application/json", **auth)
        self.assertEqual(r2.status_code, 200, r2.content)
        self.assertFalse(r2.json()["comment"]["approved"])
        target = Comment.objects.get(pk=cid)
        r3 = self.client.get(f"/api/courses/{target.course_id}/comments/")
        self.assertNotIn(target.text, [c["text"] for c in r3.json()["comments"]])

        # un-hide → visible again
        r4 = self.client.patch(f"/api/admin/comments/{cid}/", data='{"approved": true}',
                               content_type="application/json", **auth)
        self.assertEqual(r4.status_code, 200)
        r5 = self.client.get(f"/api/courses/{target.course_id}/comments/")
        self.assertIn(target.text, [c["text"] for c in r5.json()["comments"]])

    def test_comment_moderation_forbidden_without_admin(self):
        resp = self.get("/api/admin/comments/", self.token)
        self.assertEqual(resp.status_code, 403)
