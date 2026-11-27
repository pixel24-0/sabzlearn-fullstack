"""Database models — SabzLearn backend."""

import secrets

from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.db import models


class UserManager(BaseUserManager):
    use_in_migrations = True

    def create_user(self, phone=None, email=None, password=None, **extra):
        if not phone and not email:
            raise ValueError("یک شماره موبایل یا ایمیل لازم است")
        user = self.model(phone=phone, email=email or None, **extra)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_superuser(self, phone, password, **extra):
        extra.setdefault("is_staff", True)
        extra.setdefault("is_superuser", True)
        extra.setdefault("name", extra.get("name") or "مدیر سایت")
        extra["provider"] = "phone"
        user = self.create_user(phone=phone, password=password, **extra)
        return user


class User(AbstractBaseUser):
    """Site user — identified by mobile number (or email); password optional."""

    username = None
    phone = models.CharField("شماره موبایل", max_length=15, unique=True, null=True, blank=True)
    email = models.EmailField("ایمیل", unique=True, null=True, blank=True)
    name = models.CharField("نام و نام خانوادگی", max_length=60)
    bio = models.CharField("درباره من", max_length=80, blank=True, default="")
    avatar_color = models.PositiveSmallIntegerField("رنگ آواتار", default=0)
    provider = models.CharField("روش ورود", max_length=10, default="phone")
    settings = models.JSONField("تنظیمات اعلان‌ها", default=dict, blank=True)
    since = models.BigIntegerField("زمان عضویت (ms)", null=True, blank=True)

    is_staff = models.BooleanField(default=False)
    is_superuser = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)

    objects = UserManager()
    USERNAME_FIELD = "phone"
    REQUIRED_FIELDS = []

    class Meta:
        verbose_name = "کاربر"
        verbose_name_plural = "کاربران"

    def __str__(self):
        return self.name + (" / " + self.phone if self.phone else "")

    @property
    def is_authenticated(self):
        return True

    @property
    def is_anonymous(self):
        return False

    def has_module_perms(self, app_label):
        return self.is_superuser

    def has_perm(self, perm, obj=None):
        return self.is_superuser

    def ensure_defaults(self):
        if not self.since:
            import time

            self.since = int(time.time() * 1000)
        if not isinstance(self.settings, dict):
            self.settings = {}
        self.settings.setdefault("deals", True)
        self.settings.setdefault("sms", True)


class ApiToken(models.Model):
    """Bearer token for the JSON API (Authorization: Token <key>)."""

    key = models.CharField(max_length=40, primary_key=True)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="api_tokens")
    created_at = models.DateTimeField(auto_now_add=True)

    @classmethod
    def issue(cls, user):
        """Allow a few concurrent sessions; drop the oldest beyond 5."""
        for old in cls.objects.filter(user=user).order_by("-created_at")[4:]:
            old.delete()
        return cls.objects.create(user=user, key=secrets.token_hex(20))

    def __str__(self):
        return self.key


class Otp(models.Model):
    """One-time login/registration code (demo: no SMS gateway)."""

    PURPOSE_LOGIN = "login"
    PURPOSE_REGISTER = "register"
    PURPOSE_RESET = "reset"

    identity = models.CharField("شماره یا ایمیل", max_length=120, db_index=True)
    purpose = models.CharField(max_length=10, choices=[
        (PURPOSE_LOGIN, "ورود"), (PURPOSE_REGISTER, "ثبت‌نام"), (PURPOSE_RESET, "بازیابی رمز"),
    ])
    code = models.CharField(max_length=5)
    reset_token = models.CharField(max_length=40, blank=True, default="")
    tries = models.PositiveSmallIntegerField(default=0)
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "کد تایید"
        verbose_name_plural = "کدهای تایید"


class Teacher(models.Model):
    slug = models.SlugField(primary_key=True, max_length=40)
    name = models.CharField(max_length=80)
    avatar = models.CharField(max_length=80)
    role = models.CharField(max_length=120)
    bio = models.TextField()
    students_num = models.PositiveBigIntegerField(default=0)

    def __str__(self):
        return self.name


class Category(models.Model):
    slug = models.SlugField(primary_key=True, max_length=40)
    name = models.CharField(max_length=60)
    icon = models.CharField(max_length=80)
    mic = models.CharField(max_length=40, blank=True, default="")
    sub = models.JSONField(default=list, blank=True)

    class Meta:
        verbose_name = "دسته‌بندی"
        verbose_name_plural = "دسته‌بندی‌ها"

    def __str__(self):
        return self.name


class Course(models.Model):
    """Mirror of the front-end catalog (js/data.js) so the backend can
    validate ids, build order snapshots and count likes/comments."""

    id = models.SlugField(primary_key=True, max_length=40)
    title = models.CharField(max_length=200)
    short = models.CharField(max_length=120, blank=True, default="")
    desc = models.TextField(blank=True, default="")
    long_desc = models.TextField(blank=True, default="")
    cover = models.CharField(max_length=80)
    teacher = models.ForeignKey(Teacher, on_delete=models.PROTECT, related_name="courses")
    cat = models.ForeignKey(Category, on_delete=models.PROTECT, related_name="courses")
    rate = models.CharField(max_length=4, default="۵")
    rate_num = models.PositiveSmallIntegerField(default=5)
    level = models.CharField(max_length=40)
    off = models.CharField(max_length=10, blank=True, default="")
    price = models.CharField(max_length=40, blank=True, default="")
    price_num = models.PositiveBigIntegerField(default=0)
    old_price = models.CharField(max_length=40, blank=True, default="")
    old_price_num = models.PositiveBigIntegerField(default=0)
    students = models.CharField(max_length=20, blank=True, default="")
    students_num = models.PositiveBigIntegerField(default=0)
    topic = models.CharField(max_length=60, blank=True, default="")
    is_new = models.BooleanField(default=False)
    free = models.BooleanField(default=False)
    hours = models.CharField(max_length=8, blank=True, default="")
    chapters = models.CharField(max_length=8, blank=True, default="")
    videos = models.CharField(max_length=8, blank=True, default="")
    status = models.CharField(max_length=40, blank=True, default="")
    updated = models.CharField(max_length=20, blank=True, default="")
    likes = models.PositiveIntegerField(default=0)
    learn = models.JSONField(default=list, blank=True)
    reqs = models.JSONField(default=list, blank=True)
    sessions = models.JSONField(default=list, blank=True)

    class Meta:
        verbose_name = "دوره"
        verbose_name_plural = "دوره‌ها"

    def __str__(self):
        return self.title


class Coupon(models.Model):
    code = models.CharField(max_length=20, primary_key=True)
    percent = models.PositiveSmallIntegerField()
    active = models.BooleanField(default=True)

    def __str__(self):
        return self.code


class CartItem(models.Model):
    """One course inside a signed-in user's cart."""

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="cart_items")
    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = [("user", "course")]
        ordering = ["created_at"]


class CartMeta(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="cart_meta")
    coupon = models.ForeignKey(Coupon, null=True, blank=True, on_delete=models.SET_NULL)


class Order(models.Model):
    STATUS_PENDING = "pending"
    STATUS_PAID = "paid"
    STATUS_CANCELED = "canceled"
    STATUSES = [
        (STATUS_PENDING, "در انتظار پرداخت"),
        (STATUS_PAID, "پرداخت‌شده"),
        (STATUS_CANCELED, "لغو شده"),
    ]

    code = models.CharField(max_length=16, unique=True)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="orders")
    total = models.PositiveBigIntegerField(default=0)
    discount = models.PositiveBigIntegerField(default=0)
    # default "paid": the legacy flow (order created directly = purchase done)
    # keeps its meaning; only the online-gateway flow creates "pending" orders.
    status = models.CharField(max_length=10, choices=STATUSES, default=STATUS_PAID, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "سفارش"
        verbose_name_plural = "سفارش‌ها"

    def __str__(self):
        return self.code


class OrderItem(models.Model):
    """Snapshot of the course at purchase time (same shape the front-end uses)."""

    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="items")
    course = models.ForeignKey(Course, null=True, on_delete=models.SET_NULL, related_name="+")
    course_slug = models.SlugField(max_length=40)
    title = models.CharField(max_length=200)
    cover = models.CharField(max_length=80)
    teacher = models.CharField(max_length=80)
    avatar = models.CharField(max_length=80)
    price = models.CharField(max_length=40, blank=True, default="")
    price_num = models.PositiveBigIntegerField(default=0)
    old_price_num = models.PositiveBigIntegerField(default=0)
    off = models.CharField(max_length=10, blank=True, default="")
    free = models.BooleanField(default=False)


class License(models.Model):
    """Course license key — issued automatically for every paid course
    inside an order (free enrollments don't get one)."""

    STATUS_ACTIVE = "active"

    code = models.CharField(max_length=24, unique=True)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="licenses")
    course = models.ForeignKey(Course, null=True, on_delete=models.SET_NULL, related_name="+")
    course_slug = models.SlugField(max_length=40)
    title = models.CharField(max_length=200)
    cover = models.CharField(max_length=80)
    status = models.CharField(max_length=10, default=STATUS_ACTIVE)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "لایسنس"
        verbose_name_plural = "لایسنس‌ها"

    def __str__(self):
        return self.code


class CourseLike(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="likes")
    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="like_set")

    class Meta:
        unique_together = [("user", "course")]


class Comment(models.Model):
    """Course comments — seeded demo reviews have user=None."""

    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="comments")
    user = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="comments")
    name = models.CharField(max_length=60)
    text = models.TextField()
    is_seed = models.BooleanField(default=False)
    is_approved = models.BooleanField("تایید شده", default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class Ticket(models.Model):
    STATUS_OPEN = "open"
    STATUS_CLOSED = "closed"

    DEPTS = [("tech", "پشتیبانی فنی"), ("edu", "آموزشی و مشاوره دوره"),
             ("fin", "مالی و پرداخت"), ("other", "پیشنهاد و انتقاد")]
    PRIOS = [("low", "کم"), ("mid", "متوسط"), ("high", "زیاد")]

    code = models.CharField(max_length=16, unique=True)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="tickets")
    subject = models.CharField(max_length=80)
    dept = models.CharField(max_length=10, choices=DEPTS, default="tech")
    prio = models.CharField(max_length=5, choices=PRIOS, default="mid")
    course_slug = models.SlugField(max_length=40, blank=True, default="")
    status = models.CharField(max_length=8, default=STATUS_OPEN, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "تیکت"
        verbose_name_plural = "تیکت‌ها"


class TicketMessage(models.Model):
    ticket = models.ForeignKey(Ticket, on_delete=models.CASCADE, related_name="messages")
    text = models.TextField()
    is_support = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]


class Question(models.Model):
    code = models.CharField(max_length=16, unique=True)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="questions")
    course = models.ForeignKey(Course, null=True, on_delete=models.SET_NULL, related_name="+")
    course_slug = models.SlugField(max_length=40, blank=True, default="")
    title = models.CharField(max_length=100)
    text = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class WalletTx(models.Model):
    KIND_TOPUP = "topup"
    KIND_ADJUST = "adjust"

    code = models.CharField(max_length=16, unique=True)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="wallet_txs")
    amount = models.BigIntegerField("مبلغ", default=0)
    kind = models.CharField(max_length=10, default=KIND_TOPUP)
    note = models.CharField("توضیح", max_length=120, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class NotifyRequest(models.Model):
    """«وقتی آماده شد خبرم کن» — requests for coming-soon features."""

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="notify_requests")
    key = models.CharField(max_length=30)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = [("user", "key")]


class ContactMsg(models.Model):
    """Contact / teach-request form submissions (public endpoint)."""

    KIND_SUPPORT = "support"
    KIND_TEACH = "teach"
    KIND_OTHER = "other"

    name = models.CharField("نام", max_length=60)
    email = models.EmailField("ایمیل")
    kind = models.CharField("نوع", max_length=10, default=KIND_SUPPORT)
    subject = models.CharField("موضوع", max_length=120)
    message = models.TextField("متن پیام", max_length=2000)
    done = models.BooleanField("بررسی شده", default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "پیام تماس"
        verbose_name_plural = "پیام‌های تماس"

    def __str__(self):
        return self.name + " — " + self.subject


class Payment(models.Model):
    """One payment attempt for an order (full gateway audit trail).

    `method="sandbox"` is the built-in simulator from api/payments.py — a
    stand-in so the whole payment flow is exercisable without provider
    credentials. It is labelled as sandbox everywhere and never pretends
    to be a real charge. A real provider is added by implementing the
    same adapter interface; nothing else changes.
    """

    STATUS_PENDING = "pending"
    STATUS_PAID = "paid"
    STATUS_FAILED = "failed"
    STATUS_CANCELED = "canceled"
    STATUSES = [
        (STATUS_PENDING, "در انتظار پرداخت"),
        (STATUS_PAID, "پرداخت‌شده"),
        (STATUS_FAILED, "ناموفق"),
        (STATUS_CANCELED, "لغو شده"),
    ]

    code = models.CharField(max_length=16, unique=True)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="payments")
    order = models.ForeignKey(Order, null=True, blank=True, on_delete=models.SET_NULL, related_name="payments")
    amount = models.PositiveBigIntegerField("مبلغ", default=0)
    method = models.CharField("درگاه", max_length=20, default="sandbox")
    status = models.CharField("وضعیت", max_length=10, choices=STATUSES, default=STATUS_PENDING, db_index=True)
    authority = models.CharField("توکن درگاه", max_length=64, unique=True, null=True, blank=True)
    ref = models.CharField("کد پیگیری درگاه", max_length=64, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    paid_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["user", "status"])]
        verbose_name = "پرداخت"
        verbose_name_plural = "پرداخت‌ها"

    def __str__(self):
        return f"{self.code} {self.status} {self.amount}"


class AdminLog(models.Model):
    """Audit trail of staff actions — who did what, to what, when."""

    admin = models.ForeignKey(User, null=True, on_delete=models.SET_NULL, related_name="admin_logs")
    action = models.CharField("اقدام", max_length=40, db_index=True)
    target = models.CharField("هدف", max_length=120, blank=True, default="")
    detail = models.CharField("جزئیات", max_length=220, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "لاگ مدیریت"
        verbose_name_plural = "لاگ‌های مدیریت"

    def __str__(self):
        return f"{self.action} — {self.target}"
