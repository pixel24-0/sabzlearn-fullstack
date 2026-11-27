<div align="center">

# 🎓 کلون سبزلرن — پلتفرم آموزش آنلاین فول‌استک

**یک پلتفرم کامل فروش دوره: API جیسون با Django 5 + فروشگاه RTL با جاوااسکریپت خالص — با احراز هویت، سبد خرید، سفارش، کیف پول، تیکت و پنل مدیریت کامل.**

![CI](https://github.com/pixel24-0/sabzlearn-fullstack/actions/workflows/ci.yml/badge.svg)
![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?logo=python&logoColor=white)
![Django](https://img.shields.io/badge/Django-5.2-092E20?logo=django&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-Vanilla%20ES6-F7DF1E?logo=javascript&logoColor=black)
![Tests](https://img.shields.io/badge/tests-94%20passing-16a34a)
![License](https://img.shields.io/badge/license-MIT-blue)

📖 مستندات انگلیسی: [README.md](README.md)

</div>

---

## ✨ امکانات

**فروشگاه و تجربه‌ی یادگیری**
- ۲۱ دوره‌ی سیدشده در ۱۰ دسته‌بندی با ۱۰ مدرس — امتیازدهی، قیمت‌گذاری، تخفیف‌های زمان‌دار، جست‌وجو و فیلتر و مرتب‌سازی
- صفحه‌ی دوره با سرفصل‌ها، پرسش‌وپاسخ و دیدگاه‌های تاییدشده توسط ادمین، لایک‌ها و پروفایل مدرس‌ها
- رابط کاربری کامل فارسی و راست‌به‌چپ، حالت شب و روز، ریسپانسیو — با ES6 خالص، بدون هیچ فریم‌ورکی

**حساب کاربری و فروش**
- ورود و ثبت‌نام با کد یک‌بارمصرف (OTP) **و** ورود با ایمیل و رمز عبور + بازیابی رمز
- نشست‌های توکن Bearer — حداکثر ۵ دستگاه همزمان، باطل‌کردن خودکار قدیمی‌ترین
- سبد خرید با موتور کد تخفیف زمان‌دار (`SABZ50`) و پرداخت با درگاه سندباکس
- صدور خودکار لایسنس بعد از ثبت‌نام موفق (رایگان یا پرداخت‌شده) — قابل دانلود در پنل کاربری
- کیف پول با شارژ و گردش حساب؛ تیکت پشتیبانی با پاسخ‌دهی، بستن و بازگشایی؛ فرم تماس

**پنل مدیریت** (آدرس مخفی + احراز هویت اختصاصی با کوکی HttpOnly)
- داشبورد آمار زنده (درآمد، کاربران، دوره‌ها، تیکت‌ها)
- مدیریت کاربران، سفارش‌ها (تایید پرداخت / ابطال)، تیکت‌ها، کد تخفیف، دوره‌ها، تایید دیدگاه‌ها و پیام‌ها
- ویرایشگر تنظیمات سایت (نام، لوگو، رنگ تم، بنرها)، آپلود فایل، وضعیت API و لاگ فعالیت

**مهندسی بک‌اند**
- API جیسون دست‌نویس با بیش از ۶۰ اندپوینت روی Django 5.2 — بدون DRF و کاملاً شفاف
- مدل کاربر سفارشی (شناسه با شماره موبایل یا ایمیل) با تنظیمات JSONField
- میدلور محدودسازی نرخ درخواست با کش دیتابیس، میدلور CORS با لیست سفید، لاگ فعالیت ادمین
- سرو فایل استاتیک با WhiteNoise، تنظیمات از طریق `.env`، اداپتور ایمیل SMTP (رسید خرید و پاسخ تیکت)
- درگاه پرداخت سندباکس پشت یک اینترفیس اداپتور — جاگذاری زرین‌پال یا هر درگاه دیگر بدون تغییر ویوها
- **۹۴ تست جنگو** که کل سطح API را پوشش می‌دهند

## 📸 اسکرین‌شات‌ها

| صفحه اصلی | دوره‌ها |
| --- | --- |
| ![Home](docs/screenshots/home.png) | ![Courses](docs/screenshots/courses.png) |

| صفحه دوره | پنل کاربری |
| --- | --- |
| ![Course](docs/screenshots/course-detail.png) | ![Dashboard](docs/screenshots/dashboard.png) |

| ورود / OTP | پنل مدیریت |
| --- | --- |
| ![Login](docs/screenshots/login.png) | ![Admin](docs/screenshots/admin.png) |

## 🚀 راه‌اندازی سریع

```bash
git clone https://github.com/pixel24-0/sabzlearn-fullstack.git
cd sabzlearn-fullstack/backend

python -m venv venv && source venv/bin/activate
pip install -r requirements.txt

cp .env.example .env            # برای اجرای لوکال تنظیمات پیش‌فرض کافی است (DEMO_OTP=1)
python manage.py migrate
python manage.py seed_catalog   # ۲۱ دوره، مدرس‌ها، کد تخفیف SABZ50 و حساب‌های نمونه
python manage.py runserver
```

بعد <http://127.0.0.1:8000> را باز کنید — فروشگاه مستقیم توسط همان جنگو سرو می‌شود.
با `DEMO_OTP=1` کد ورود روی صفحه نمایش داده می‌شود (در این نسخه درگاه پیامکی وجود ندارد).

## 🔑 حساب‌های نمونه

| نقش | کجا | شناسه | رمز |
| --- | --- | --- | --- |
| ادمین سایت (پنل مدیریت) | صفحه‌ی مخفی ادمین (`project/53c240*.html`) | `PIXEL` | `ranch.240F` |
| ادمین جنگو | `/admin/` | `09120000000` | `admin123` |
| مشتری نمونه | صفحه‌ی ورود | `demo@sabzlearn.ir` | `demo1234` |

> این حساب‌ها توسط `seed_catalog` ساخته می‌شوند — **قبل از هر استقرار واقعی رمزها را عوض کنید.**

## 🧪 تست‌ها

```bash
python backend/manage.py test    # ۹۴ تست — احراز هویت، سبد، سفارش، لایسنس،
                                 # کیف پول، تیکت، دیدگاه‌ها، ادمین و محدودسازی نرخ
```

CI همین مجموعه را روی پایتون ۳.۱۱ و ۳.۱۲ برای هر پوش و PR اجرا می‌کند.

## 📦 استقرار

راهنمای تست‌شده برای هاست اشتراکی ایران و VPS: [`backend/deploy/README-fa.md`](backend/deploy/README-fa.md)

- **cPanel + Passenger** — آپلود، ساخت Python App، تمام (۵ دقیقه)
- **VPS** — اسکریپت آماده‌ی `deploy/start.sh` یا کانفیگ nginx + gunicorn
- سخت‌سازی HTTPS، دامنه‌های مجاز CSRF و لیست سفید CORS از طریق `.env`

## 🗺 نقشه‌ی راه

- [ ] اتصال درگاه پیامک واقعی (اداپتور OTP جدا شده است)
- [ ] اداپتور زرین‌پال (اینترفیس اداپتور آماده است)
- [ ] پیگیری پیشرفت ویدیو در هر جلسه
- [ ] مهاجرت به DRF و ساخت OpenAPI Schema
- [ ] Dockerfile و docker-compose (nginx / postgres)

## 📄 مجوز

[MIT](LICENSE) — آزاد برای استفاده، یادگیری و توسعه.

---

<div align="center">

**فربد** — توسعه‌دهنده فول‌استک (Python · Django · JavaScript)

[![Email](https://img.shields.io/badge/email-syx4000.s%40gmail.com-EA4335?logo=gmail&logoColor=white)](mailto:syx4000.s@gmail.com)
[![GitHub](https://img.shields.io/badge/GitHub-pixel24--0-181717?logo=github&logoColor=white)](https://github.com/pixel24-0)

</div>
