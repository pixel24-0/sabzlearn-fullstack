# نقشه‌ی کامل API — سبزلرن

همه‌ی پاسخ‌ها JSON با ساختار `{"ok": true, ...}` یا `{"ok": false, "error": "...", "errors": {فیلد: پیام}}` هستند.
احراز هویت با توکن در هدر: `Authorization: Token <key>`. کلیدها در جدول‌های `ApiToken` ذخیره می‌شوند و با مسدودسازی کاربر حذف می‌شوند.

محدودسازی نرخ (rate limit): نقاط حساس محدود شده‌اند — کد تایید ۵/دقیقه به‌ازای هر شماره/ایمیل و ۲۰/دقیقه هر IP، تایید کد ۱۰/دقیقه، ورود با رمز و فراموشی رمز ۸/دقیقه، فرم تماس ۵/ساعت، ثبت نظر ۱۵/۱۰دقیقه و تیکت جدید ۵/۳۰دقیقه به‌ازای هر کاربر، شروع پرداخت ۳۰/ساعت، لغو سفارش و شارژ کیف پول ۱۰/ساعت. پاسخِ عبور از حد: `429`.

CORS: به‌طور پیش‌فرض هر Origin منعکس می‌شود (حالت توسعه — امن است چون احراز هویت با توکنِ هدر است نه کوکی). در عملیات با `CORS_ALLOW_ORIGINS` در `.env` فقط دامنه‌های مجاز پاسخ CORS می‌گیرند.

## عمومی (بدون توکن)

| متد و مسیر | کارکرد |
|---|---|
| `GET /api/ping/` | سلام سرور + نسخه + وضعیت DEMO_OTP |
| `GET /api/catalog/` | کل کاتالوگ: مدرسین، دسته‌ها، دوره‌ها (select_related) |
| `POST /api/contact/` | ثبت پیام «تماس با ما» / «تدریس در سبزلرن» (+ اعلان ایمیلی مدیر) |

## احراز هویت

| متد و مسیر | کارکرد |
|---|---|
| `POST /api/auth/request-code/` | ارسال کد تایید (register / login / reset) — ثبت‌نام فقط با ایمیل |
| `POST /api/auth/verify/` | تایید کد → توکن؛ ثبت‌نام، ورود یا ریست |
| `POST /api/auth/login/` | ورود با رمز عبور (ایمیل یا شماره‌های قدیمی) |
| `POST /api/auth/reset-password/` | رمز جدید با کد تایید |
| `POST /api/auth/logout/` | حذف توکن جاری |

## حساب کاربری

| متد و مسیر | کارکرد |
|---|---|
| `GET /api/me/` · `PATCH /api/me/` | پروفایل: نام، بایو، ایمیل، تنظیمات اعلان |
| `POST /api/me/password/` | تغییر رمز (با رمز فعلی) |
| `GET/POST/DELETE /api/cart/` · `POST /api/cart/clear/` | سبد خرید |
| `GET/POST/DELETE /api/coupon/` | اعمال/حذف کد تخفیف روی سبد |
| `GET /api/orders/` · `POST /api/orders/` | لیست/ساخت سفارش — `{"pay":"online"}` سفارشِ «در انتظار پرداخت» می‌سازد؛ قیمت و تخفیف همیشه در سرور محاسبه می‌شود؛ خرید تکراری رد می‌شود (transaction.atomic + قفل ردیف کاربر). مالکیتِ دوره فقط با سفارشِ «پرداخت‌شده» قطعی می‌شود و دوره‌ی داخل سفارشِ در انتظار، در سبد/چک‌اوتِ جدید رد می‌شود (جلوگیری از پرداخت دوباره) |
| `POST /api/orders/<code>/cancel/` | لغو سفارشِ در انتظارِ خود کاربر — پرداختِ بازِ همان سفارش هم لغو می‌شود و دوره‌ها دوباره قابل خرید (۱۰/ساعت) |
| `POST /api/enroll-free/` | ثبت‌نام رایگان |
| `GET /api/licenses/` | کلیدهای لایسنس دوره‌های نقدی |
| `GET /api/wallet/` · `POST /api/wallet/topup/` | کیف پول و شارژ از مسیر درگاه (۱۰هزار تا ۵۰ میلیون تومان) — پاسخ، پرداختِ در انتظار + مسیر redirect است و موجودی فقط در کال‌بکِ تاییدشده شارژ می‌شود (۱۰/ساعت) |
| `GET/POST /api/tickets/` + `reply/close/reopen/delete` | تیکت پشتیبانی |
| `GET/POST /api/questions/` · `DELETE /api/questions/<code>/` | پرسش و پاسخ دوره‌ها |
| `GET/POST/DELETE /api/likes/` | لایک دوره |
| `GET/POST /api/courses/<id>/comments/` | نظرات دوره |

## پرداخت (درگاه adapter — `api/payments.py`)

درگاه فعلی `sandbox` است (شبیه‌ساز کامل چرخه). درگاه واقعی = پیاده‌سازی همان دو متد adapter + یک متغیر env.

| متد و مسیر | کارکرد |
|---|---|
| `GET /api/payments/` | تاریخچه پرداخت‌های من |
| `POST /api/payments/` | `{"order":"SBZ-12345"}` → ساخت/ادامه‌ی پرداخت در انتظار سفارش (idempotent) **یا** `{"payment":"PAY-12345"}` → ادامه‌ی همان تلاشِ در انتظارِ قبلی (پرداخت سفارش یا شارژ کیف پول) + مسیر redirect |
| `GET /api/payments/<code>/` | وضعیت پرداخت + سفارش |
| `POST /api/payments/<code>/callback/` | کال‌بک درگاه با `{"authority": ...}` → تایید → پرداختِ سفارش: صدور لایسنس‌ها + رسید ایمیلی؛ شارژ کیف پول: اعتبارِ یک‌باره‌ی تراکنش WalletTx. **Idempotent**: کال‌بک تکراری همان نتیجه را می‌دهد و نه لایسنس تکراری می‌سازد و نه دوباره شارژ می‌کند |
| `POST /api/payments/<code>/cancel/` | لغو پرداختِ در انتظار |

صفحه‌ی شبیه‌ساز: `pay-sandbox.html?pay=<code>` — پرداخت موفق یا انصراف.

## مدیریت (فقط is_staff — دکوراتور `admin_required`)

| متد و مسیر | کارکرد |
|---|---|
| `GET /api/admin/stats/` | آمار داشبورد |
| `GET /api/admin/users/` · `GET/PATCH/DELETE /api/admin/users/<id>/` | کاربران: جستجو/فیلتر/مرتب‌سازی در فرانت؛ نقش، مسدود/آزاد (با حذف همه‌ی توکن‌ها)، شارژ کیف پول، تغییر رمز |
| `GET /api/admin/orders/` · `GET /api/admin/orders/<code>/` | لیست سفارش‌ها (فیلتر وضعیت + جستجو) و جزئیات کامل با اقلام و تلاش‌های پرداخت |
| `PATCH /api/admin/orders/<code>/` | تصمیم مدیر روی سفارش در انتظار: `{"action":"mark-paid"}` تایید پرداخت نقدی → صدور لایسنس + رسید ایمیلی؛ `{"action":"cancel"}` لغو — هر دو در لاگ فعالیت ثبت می‌شوند |
| `GET /api/admin/messages/` · `PATCH/DELETE /api/admin/messages/<id>/` | پیام‌های تماس با ما |
| `GET /api/admin/tickets/` · `GET /api/admin/tickets/<code>/` | لیست و جزئیات تیکت هر کاربر |
| `POST /api/admin/tickets/<code>/reply/` | پاسخ پشتیبانی (+ اعلان ایمیلی به کاربر) |
| `POST /api/admin/tickets/<code>/close|reopen/` | بستن/بازکردن تیکت |
| `GET/POST /api/admin/coupons/` · `PATCH/DELETE /api/admin/coupons/<code>/` | مدیریت کد تخفیف (درصد ۱ تا ۹۰) |
| `GET /api/admin/courses/` · `PATCH /api/admin/courses/<id>/` | لیست دوره‌ها؛ تغییر وضعیت (فعال/به‌زودی) و درصد تخفیف |
| `GET /api/admin/log/` | لاگ فعالیت مدیرها (۱۵۰ رکورد آخر) |

## مدل‌های دیتابیس

`User, ApiToken, Otp, Teacher, Category, Course, Coupon, CartItem, CartMeta, Order(+status), OrderItem, License, CourseLike, Comment, Ticket, TicketMessage, Question, WalletTx, NotifyRequest, ContactMsg, Payment, AdminLog`

نکات یکپارچگی: قیمت/تخفیف فقط در سرور؛ صدور لایسنس `get_or_create` (idempotent)؛ بن کاربر همه‌ی توکن‌ها را می‌کشد؛ شارژ/پرداخت‌های حساس در `transaction.atomic`.
