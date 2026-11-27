# راهنمای استقرار روی هاست — سبزلرن (Django + فرانت‌اند)

این پروژه با هر دو حالت کار می‌کند و آماده‌ی آپلود مستقیم روی هاست است:

| گزینه | مناسب برای | راهنما |
|---|---|---|
| **۱ — cPanel (Setup Python App)** | هاست اشتراکی رایج (ایران‌سرور، پارس‌پک، …) | بخش ۱ |
| **۲ — سرور مجازی VPS (nginx + gunicorn)** | سرور اختصاصی/VPS لینوکس | بخش ۲ |
| **۳ — اجرای سریع محلی** | تست قبل از خرید هاست | بخش ۳ |

> کل پروژه = پوشه‌ی `backend/` (جنگو) + پوشه‌ی `project/` (فرانت‌اند). جنگو **هر دو را سرو می‌کند**: همان یک دامنه هم سایت را می‌دهد هم API را. نیازی به هاست جداگانه برای فرانت‌اند نیست.

---

## ۱) استقرار روی هاست اشتراکی cPanel

### ۱.۱ آپلود فایل‌ها
1. کل پوشه‌ی پروژه (یا فایل zip) را در **File Manager** آپلود و در مسیر مثلاً `~/sabzlearn` باز کنید.
   ساختار نهایی باید این باشد: `~/sabzlearn/backend/…` و `~/sabzlearn/project/…`
2. داخل پوشه‌ی `backend` یک فایل `.env` بسازید (رونوشت از `.env.example`) و **حتماً `DJANGO_SECRET_KEY` را عوض کنید**:

   ```env
   DJANGO_SECRET_KEY=یک-کلید-طولانی-تصادفی
   DJANGO_DEBUG=0
   DJANGO_ALLOWED_HOSTS=your-domain.com,www.your-domain.com
   DEMO_OTP=1
   ```

### ۱.۲ ساخت اپلیکیشن پایتون
1. در cPanel به **Setup Python App** بروید → **Create Application**.
2. مقادیر:
   - Python version: بالاترین موجود (۳.۱۱ یا ۳.۱۲)
   - Application root: `sabzlearn/backend` (همان مسیر داخل home، بدون `/home/username`)
   - Application URL: دامنه یا ساب‌دامنه‌ی مورد نظر
   - **Application Startup file: `passenger_wsgi.py`** (این فایل از قبل در `backend/deploy/` هست — آن را یک بار در File Manager به داخل پوشه‌ی `backend` منتقل/کپی کنید)
   - Application Entry point: `application` (همین‌طور که هست)
3. **Create** را بزنید. cPanel خودش virtualenv می‌سازد؛ مسیر آن (مثل `source /home/user/virtualenv/sabzlearn/backend/3.12/bin/activate`) را کپی کنید چون بعداً لازم می‌شود.

### ۱.۳ نصب وابستگی‌ها و راه‌اندازی
از ترمینال cPanel (یا SSH اگر دارید):

```bash
source /home/USERNAME/virtualenv/sabzlearn/backend/3.12/bin/activate   # مسیر پنل خودتان
cd ~/sabzlearn/backend
pip install -r requirements.txt
python manage.py migrate --noinput
python manage.py collectstatic --noinput
python manage.py seed_catalog          # داده‌های نمونه دوره‌ها (تکرارش بی‌ضرر است)
python manage.py createsuperuser       # مدیر ادمین جنگو
```

> اگر ترمینال ندارید: در صفحه‌ی Setup Python App، دکمه‌ی **Run pip install** و دکمه‌ی **Run Python script** هست؛ `requirements.txt` را با Run pip و migrate/seed را با Run Python script (`manage.py` به‌علاوه‌ی آرگومان) اجرا کنید.

### ۱.۴ ری‌استارت و تست
1. در Setup Python App دکمه‌ی **Restart** را بزنید (یا فایل `tmp/restart.txt` را در File Manager لمس کنید).
2. آدرس دامنه را باز کنید — باید صفحه‌ی اصلی سایت بیاید. `your-domain.com/api/ping/` هم باید JSON بدهد.
3. ادمین: `your-domain.com/admin/`

---

## ۲) استقرار روی VPS (Ubuntu/Debian)

```bash
# پروژه را روی سرور بگذارید (git clone یا scp)، سپس:
cd sabzlearn/backend
cp .env.example .env && nano .env      # کلید و دامنه‌ها را تنظیم کنید
chmod +x deploy/start.sh
./deploy/start.sh                      # venv + pip + migrate + collectstatic + seed + gunicorn
```

gunicorn روی `127.0.0.1:8000` بالا می‌آید. nginx را وصل کنید:

```bash
sudo cp deploy/nginx.conf.example /etc/nginx/sites-available/sabzlearn
sudo nano /etc/nginx/sites-available/sabzlearn   # server_name را ویرایش کنید
sudo ln -s /etc/nginx/sites-available/sabzlearn /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

اجرای ماندگار با systemd — `sudo nano /etc/systemd/system/sabzlearn.service`:

```ini
[Unit]
Description=SabzLearn Django app
After=network.target

[Service]
User=www-data
WorkingDirectory=/opt/sabzlearn/backend
Environment="DJANGO_SETTINGS_MODULE=backend.settings"
ExecStart=/opt/sabzlearn/backend/venv/bin/gunicorn -c deploy/gunicorn.conf.py
Restart=always

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now sabzlearn
```

HTTPS با certbot:

```bash
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com -d www.your-domain.com
# سپس در .env این دو خط را فعال کنید و با ./deploy/start.sh ری‌استارت کنید:
#   DJANGO_SECURE_SSL_REDIRECT=1
#   DJANGO_CSRF_TRUSTED_ORIGINS=https://your-domain.com
```

---

## ۳) اجرای سریع محلی (تست)

```bash
cd backend
pip install -r requirements.txt
python manage.py migrate
python manage.py seed_catalog
python manage.py runserver            # http://127.0.0.1:8000
```

برای تست «مثل هاست» با gunicorn و DEBUG=0: `DJANGO_DEBUG=0 gunicorn -c deploy/gunicorn.conf.py`

---

## مرجع متغیرهای `.env`

| متغیر | پیش‌فرض | توضیح |
|---|---|---|
| `DJANGO_SECRET_KEY` | کلید دمو | **در هاست حتماً عوض کنید** — تولید: `python -c "import secrets; print(secrets.token_urlsafe(64))"` |
| `DJANGO_DEBUG` | `0` | فقط برای توسعه `1` کنید |
| `DJANGO_ALLOWED_HOSTS` | `*` | دامنه‌های سایت، جدا با کاما |
| `DJANGO_SECURE_SSL_REDIRECT` | `0` | با https روشن (`1`) → کوکی امن + HSTS |
| `DJANGO_CSRF_TRUSTED_ORIGINS` | — | با https: `https://your-domain.com` |
| `DEMO_OTP` | `1` | کد ورود در پاسخ API برمی‌گردد (درگاه SMS وجود ندارد). اگر درگاه وصل کردید `0` کنید |
| `OTP_TTL_SECONDS` / `OTP_MAX_TRIES` | `120` / `5` | انقضا و سقف تلاش کد ورود |
| `DJANGO_DB_PATH` | `backend/db.sqlite3` | مسیر دیتابیس SQLite |
| `GUNICORN_*` | `127.0.0.1:8000` / `3` | فقط VPS |

---

## نکته‌ها و رفع اشکال رایج

- **دیتابیس**: SQLite است و هیچ تنظیمی نمی‌خواهد. فایل `db.sqlite3` داخل `backend/` ساخته می‌شود؛ هر چند وقت یک‌بار از آن بکاپ بگیرید (File Manager → Download).
- **فرانت‌اند جداگانه؟** لازم نیست؛ جنگو صفحات، CSS/JS و تصاویر را همان‌جا سرو می‌کند. اگر خواستید فرانت را روی هاست استاتیک جدا بگذارید، در فرانت `localStorage["sabz_api_base"]` را روی آدرس API ست کنید یا `js/api.js` خط `BASE` را ویرایش کنید.
- **صفحه‌ی سفید یا ۵۰۰**: لاگ را ببینید — در cPanel کنار اپ، در VPS `journalctl -u sabzlearn -e`. شایع‌ترین علت: `.env` نساخته‌اید یا `DJANGO_SECRET_KEY` پیش‌فرض مانده (فقط هشدار، خطا نمی‌دهد) یا فایل `passenger_wsgi.py` داخل پوشه‌ی `backend` نیست.
- **CSS ادمین لود نمی‌شود**: `python manage.py collectstatic --noinput` را اجرا کنید. (سایت اصلی به collectstatic نیاز ندارد — WhiteNoise بدون آن هم کار می‌کند.)
- **بالا نیامدن بعد از تغییر کد**: cPanel → دکمه Restart؛ یا `touch tmp/restart.txt` در ریشه‌ی اپ.
- **آپلود تصویر وجود ندارد**؛ هیچ پوشه‌ی media لازم نیست.
- **امنیت**: `DJANGO_DEBUG=0` روی هاست، کلید مخفی، `ALLOWED_HOSTS` محدود به دامنه‌ی خودتان.
