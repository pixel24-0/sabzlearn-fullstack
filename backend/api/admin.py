from django.contrib import admin

from .models import (CartMeta, CartItem, Category, Comment, ContactMsg, Course,
                     Coupon, CourseLike, License, NotifyRequest, Order,
                     OrderItem, Otp, Question, Teacher, Ticket, TicketMessage,
                     User, WalletTx)


@admin.register(ContactMsg)
class ContactMsgAdmin(admin.ModelAdmin):
    list_display = ("name", "email", "kind", "subject", "done", "created_at")
    list_filter = ("kind", "done")
    search_fields = ("name", "email", "subject")


@admin.register(License)
class LicenseAdmin(admin.ModelAdmin):
    list_display = ("code", "user", "title", "course_slug", "status", "created_at")
    search_fields = ("code", "user__name", "user__phone", "title")
    list_filter = ("status",)


class TicketMessageInline(admin.TabularInline):
    model = TicketMessage
    extra = 0


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0
    readonly_fields = [f.name for f in OrderItem._meta.fields]


@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    list_display = ("name", "phone", "email", "provider", "since")
    search_fields = ("name", "phone", "email")
    list_filter = ("provider",)


@admin.register(Course)
class CourseAdmin(admin.ModelAdmin):
    list_display = ("title", "id", "teacher", "cat", "free", "price_num", "likes")
    search_fields = ("title", "id")
    list_filter = ("cat", "free", "is_new")


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ("code", "user", "total", "discount", "created_at")
    inlines = [OrderItemInline]
    search_fields = ("code", "user__name", "user__phone")


@admin.register(Ticket)
class TicketAdmin(admin.ModelAdmin):
    list_display = ("code", "user", "subject", "dept", "prio", "status", "created_at")
    list_filter = ("status", "dept")
    search_fields = ("code", "subject", "user__name")
    inlines = [TicketMessageInline]


@admin.register(Comment)
class CommentAdmin(admin.ModelAdmin):
    list_display = ("course", "name", "is_seed", "created_at")
    search_fields = ("name", "text")


admin.site.register(Category)
admin.site.register(Teacher)
admin.site.register(Coupon)
admin.site.register(CartItem)
admin.site.register(CartMeta)
admin.site.register(CourseLike)
admin.site.register(Question)
admin.site.register(WalletTx)
admin.site.register(NotifyRequest)
