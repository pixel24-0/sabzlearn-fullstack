"""Seed the database from api/catalog.json (the front-end catalog).

Usage:
    python manage.py seed_catalog
Idempotent — safe to run repeatedly (update_or_create everywhere).
"""

import json
from pathlib import Path

from django.core.management.base import BaseCommand

from api.models import Category, Comment, Course, Coupon, Teacher

CATALOG = Path(__file__).resolve().parents[2] / "catalog.json"  # api/catalog.json


class Command(BaseCommand):
    help = "Seed teachers, categories, courses, coupons and demo comments"

    def handle(self, *args, **options):
        data = json.loads(CATALOG.read_text(encoding="utf-8"))

        for slug, t in data["teachers"].items():
            Teacher.objects.update_or_create(
                slug=slug,
                defaults={
                    "name": t["name"], "avatar": t["avatar"], "role": t["role"],
                    "bio": t["bio"], "students_num": t.get("studentsNum", 0),
                },
            )

        for c in data["cats"]:
            Category.objects.update_or_create(
                slug=c["slug"],
                defaults={"name": c["name"], "icon": c.get("icon", ""),
                          "mic": c.get("mic", ""), "sub": c.get("sub", [])},
            )

        for c in data["courses"]:
            Course.objects.update_or_create(
                id=c["id"],
                defaults={
                    "title": c["title"], "short": c.get("short", ""),
                    "desc": c.get("desc", ""), "long_desc": c.get("longDesc", ""),
                    "cover": c["cover"],
                    "teacher": Teacher.objects.get(slug=c["teacherSlug"]),
                    "cat": Category.objects.get(slug=c["cat"]),
                    "rate": c.get("rate", "۵"), "rate_num": c.get("rateNum", 5),
                    "level": c.get("level", ""), "off": c.get("off", ""),
                    "price": c.get("price", ""), "price_num": c.get("priceNum", 0),
                    "old_price": c.get("oldPrice", ""),
                    "old_price_num": c.get("oldPriceNum", 0),
                    "students": c.get("students", ""),
                    "students_num": c.get("studentsNum", 0),
                    "topic": c.get("topic", ""), "is_new": bool(c.get("isNew")),
                    "free": bool(c.get("free")), "hours": c.get("hours", ""),
                    "chapters": c.get("chapters", ""), "videos": c.get("videos", ""),
                    "status": c.get("status", ""), "updated": c.get("updated", ""),
                    "likes": c.get("likes", 0),
                    "learn": c.get("learn", []), "reqs": c.get("reqs", []),
                    "sessions": c.get("sessions", []),
                },
            )

        Coupon.objects.update_or_create(code="SABZ50", defaults={"percent": 50, "active": True})

        # demo site admin (staff) — manages users from admin.html / API
        from api.models import User as UserModel

        admin_user = UserModel.objects.filter(phone="09120000000").first()
        if admin_user is None:
            admin_user = UserModel.objects.create_superuser(
                phone="09120000000", password="admin123", name="مدیر سبزلرن",
            )
            admin_msg = "admin 09120000000 created (pass admin123)"
        else:
            changed = False
            if not admin_user.is_staff:
                admin_user.is_staff = True
                changed = True
            if not admin_user.has_usable_password():
                admin_user.set_password("admin123")
                changed = True
            if changed:
                admin_user.save()
            admin_msg = "admin 09120000000 already exists"

        # ------------------------------------------------------------------
        # dedicated admin handle for the secret admin page (id: PIXEL)
        pixel = UserModel.objects.filter(email="pixel@sabzlearn.ir").first()
        if pixel is None:
            pixel = UserModel.objects.create_superuser(
                phone=None, password="ranch.240F", name="PIXEL",
                email="pixel@sabzlearn.ir", provider="email",
            )
            pixel_msg = "admin PIXEL (email pixel@sabzlearn.ir) created"
        else:
            changed = False
            if not pixel.is_staff:
                pixel.is_staff = True
                changed = True
            if not pixel.check_password("ranch.240F"):
                pixel.set_password("ranch.240F")
                changed = True
            if changed:
                pixel.save()
            pixel_msg = "admin PIXEL already exists"

        n_comments = 0
        for course_id, comments in (data.get("seedComments") or {}).items():
            course = Course.objects.filter(id=course_id).first()
            if not course:
                continue
            for cm in comments:
                Comment.objects.update_or_create(
                    course=course, name=cm["name"], text=cm["text"], is_seed=True,
                    defaults={},
                )
                n_comments += 1

        # ------------------------------------------------------------------
        # demo customer (email-registered, like the new sign-up flow) with
        # rich sample data so the handover demo shows a lived-in account
        # ------------------------------------------------------------------
        from api.models import User as DemoUser, WalletTx, Ticket, TicketMessage
        from api.views import _create_order, item_snapshot
        demo_msg = "demo customer demo@sabzlearn.ir created (pass demo1234)"
        demo = DemoUser.objects.filter(email="demo@sabzlearn.ir").first()
        if not demo:
            demo = DemoUser.objects.create_user(
                phone=None, email="demo@sabzlearn.ir", password="demo1234",
                name="سارا محمدی", provider="email",
            )
            demo.bio = "دانشجوی نمونه سبزلرن؛ برای نمایش پنل کاربری ساخته شده است."
            demo.save()
            WalletTx.objects.create(
                code="WLT-DEMO-1", user=demo, amount=2000000,
                kind=WalletTx.KIND_TOPUP, note="شارژ کیف پول (نمونه)",
            )
            paid = Course.objects.filter(free=False).first()
            if paid:
                _create_order(demo, [item_snapshot(paid)])
            tkt = Ticket.objects.create(
                code="TKT-DEMO-1", user=demo,
                subject="مشکل در دانلود ویدیوی جلسه دوم", dept="tech", prio="mid",
            )
            TicketMessage.objects.create(
                ticket=tkt, is_support=False,
                text="سلام، ویدیوی جلسه دوم دوره دانلود نمی‌شود؛ لطفاً بررسی کنید.",
            )
            TicketMessage.objects.create(
                ticket=tkt, is_support=True,
                text="سلام و احترام؛ مشکل گزارش‌شده برطرف شد. لطفاً دوباره تلاش کنید.",
            )
        else:
            demo_msg = "demo customer demo@sabzlearn.ir already exists"

        self.stdout.write(self.style.SUCCESS(
            f"seeded: {Teacher.objects.count()} teachers, {Category.objects.count()} categories, "
            f"{Course.objects.count()} courses, {n_comments} demo comments, coupon SABZ50; "
            f"{admin_msg}; {pixel_msg}; {demo_msg}"
        ))
