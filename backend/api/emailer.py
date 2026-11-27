"""Fail-safe notification emails.

Every send is wrapped in try/except: an SMTP hiccup must never break the
request that triggered it (purchase, ticket reply, …). Delivery only
happens when settings.EMAIL_NOTIFICATIONS is on (env EMAIL_NOTIFICATIONS=1);
otherwise the messages are silently skipped (the console email backend is
the default, so in development the text is printed instead).
"""
import logging

from django.conf import settings
from django.core.mail import send_mail

log = logging.getLogger(__name__)


def _send(subject, body, to):
    if not settings.EMAIL_NOTIFICATIONS or not to or "@" not in str(to):
        return False
    try:
        send_mail(
            subject=subject,
            message=body,
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[to],
            fail_silently=True,
        )
        return True
    except Exception:  # never break the caller because of SMTP
        log.warning("email send failed", exc_info=True)
        return False


def purchase_receipt(user, order):
    items = "\n".join(f"• {it.title}" for it in order.items.all())
    return _send(
        subject=f"سبزلرن — رسید خرید سفارش {order.code}",
        body=(
            f"{user.name} عزیز،\n\nخرید شما با موفقیت انجام شد.\n"
            f"کد سفارش: {order.code}\nمبلغ: {order.total:,} تومان\n"
            f"دوره‌ها:\n{items}\n\n"
            "دوره‌ها اکنون در پنل کاربری شما (بخش «دوره‌های من») فعال هستند."
        ),
        to=user.email,
    )


def ticket_reply(ticket, text, from_support):
    """Notify the ticket owner about a support reply; notify the site
    admin (ADMIN_EMAIL) about new user messages."""
    if from_support:
        return _send(
            subject=f"سبزلرن — پاسخ تیکت {ticket.code}",
            body=(f"{ticket.user.name} عزیز،\n\nپاسخ پشتیبانی به تیکت «{ticket.subject}»:\n\n{text}\n"),
            to=ticket.user.email,
        )
    return _send(
        subject=f"سبزلرن — پیام جدید در تیکت {ticket.code}",
        body=f"کاربر {ticket.user.name} به تیکت «{ticket.subject}» پاسخ داد:\n\n{text}\n",
        to=settings.ADMIN_EMAIL,
    )


def contact_notification(name, subject, text):
    return _send(
        subject=f"سبزلرن — پیام جدید تماس با ما: {subject}",
        body=f"از: {name}\n\n{text}\n",
        to=settings.ADMIN_EMAIL,
    )
