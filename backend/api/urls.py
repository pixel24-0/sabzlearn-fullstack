from django.urls import path, re_path

from . import views

urlpatterns = [
    path("ping/", views.ping),
    path("contact/", views.contact),
    path("catalog/", views.catalog),
    path("site-settings/", views.site_settings),
    re_path(r"^uploads/(?P<p>[^/]+)$", views.upload_serve),

    # auth
    path("auth/request-code/", views.auth_request_code),
    path("auth/verify/", views.auth_verify),
    path("auth/login/", views.auth_login_password),
    path("auth/reset-password/", views.auth_reset_password),
    path("auth/logout/", views.auth_logout),

    # profile
    path("me/", views.me),
    path("me/password/", views.me_password),
    path("me/notify/", views.me_notify),

    # cart + coupon
    path("cart/", views.cart),
    path("cart/clear/", views.cart_clear),
    path("coupon/", views.coupon),

    # orders + free enrollment
    path("orders/", views.orders),
    path("orders/<str:code>/cancel/", views.order_cancel),
    path("enroll-free/", views.enroll_free),

    # licenses
    path("licenses/", views.licenses),

    # wallet
    path("wallet/", views.wallet),
    path("wallet/topup/", views.wallet_topup),

    # tickets
    path("tickets/", views.tickets),
    path("tickets/<str:code>/reply/", views.ticket_reply),
    path("tickets/<str:code>/close/", views.ticket_status, {"action": "close"}),
    path("tickets/<str:code>/reopen/", views.ticket_status, {"action": "reopen"}),
    path("tickets/<str:code>/delete/", views.ticket_delete),

    # questions
    path("questions/", views.questions),
    path("questions/<str:code>/delete/", views.question_delete),

    # likes
    path("likes/", views.likes),

    # comments (GET public / POST needs login)
    path("courses/<str:course_id>/comments/", views.course_comments),

    # admin — user management (staff only, frontend: admin.html)
    path("admin/stats/", views.admin_stats_view),
    path("admin/users/", views.admin_users),
    path("admin/users/<int:uid>/", views.admin_user_detail),
    path("admin/messages/", views.admin_messages),
    path("admin/messages/<int:mid>/", views.admin_message_detail),
    # admin: orders (list / detail / mark-paid / cancel)
    path("admin/orders/", views.admin_orders),
    path("admin/orders/<str:code>/", views.admin_order_detail),
    # payments (sandbox gateway adapter — see api/payments.py)
    path("payments/", views.payments),
    path("payments/<str:code>/", views.payment_status),
    path("payments/<str:code>/callback/", views.payment_callback),
    path("payments/<str:code>/cancel/", views.payment_cancel),
    # admin: tickets / coupons / courses / activity log
    path("admin/tickets/", views.admin_tickets),
    path("admin/tickets/<str:code>/", views.admin_ticket_detail),
    path("admin/tickets/<str:code>/reply/", views.admin_ticket_reply),
    path("admin/tickets/<str:code>/close/", views.admin_ticket_status, {"action": "close"}),
    path("admin/tickets/<str:code>/reopen/", views.admin_ticket_status, {"action": "reopen"}),
    path("admin/coupons/", views.admin_coupons),
    path("admin/coupons/<str:code>/", views.admin_coupon_detail),
    path("admin/courses/", views.admin_courses),
    path("admin/courses/<str:course_id>/", views.admin_course_detail),
    path("admin/settings/", views.admin_site_settings),
    path("admin/upload/", views.admin_upload),
    path("admin/comments/", views.admin_comments),
    path("admin/comments/<int:cid>/", views.admin_comment_detail),
    path("admin/api-status/", views.admin_api_status),
    path("admin/log/", views.admin_log_view),
    # dedicated admin auth — HttpOnly cookie session for the secret admin page
    path("admin-auth/login/", views.admin_auth_login),
    path("admin-auth/me/", views.admin_auth_me),
    path("admin-auth/logout/", views.admin_auth_logout),
]
