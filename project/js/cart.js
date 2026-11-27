/* =====================================================
   SabzLearn Clone — Cart Page Logic
   ===================================================== */
(function () {
  "use strict";

  var App = window.App;
  var $ = App.$;
  var IMG = "assets/img/";

  var itemsBox = $("#cart-items");
  var summary = $("#cart-summary");

  function svg(name) {
    return '<svg class="ic" aria-hidden="true"><use href="#' + name + '"></use></svg>';
  }

  /* ---------- item row ---------- */
  function cartRow(it) {
    var priceHtml = it.free
      ? '<span class="row-price is-free">رایگان</span>'
      : '<span class="row-price">' + App.money(it.priceNum) + ' <small>تومان</small></span>';

    var oldHtml = (!it.free && it.oldPriceNum && it.oldPriceNum > it.priceNum)
      ? '<div class="row-tags"><s>' + App.money(it.oldPriceNum) + '</s><span class="pill-off">' + (it.off || "تخفیف") + "</span></div>"
      : "";

    var row = App.el("div", "cart-row");
    row.setAttribute("data-id", it.id);
    row.innerHTML =
      '<img class="row-cover" src="' + IMG + App.esc(String(it.cover || "").replace(/\.png$/, ".webp")) + '" alt="' + App.esc(it.title) + '" loading="lazy">' +
      '<div class="row-body">' +
        '<h4 class="row-title">' + App.esc(it.title) + "</h4>" +
        '<div class="row-teacher"><img src="' + IMG + App.esc(String(it.avatar || "").replace(/\.png$/, ".webp")) + '" alt="' + App.esc(it.teacher) + '" loading="lazy"><span>' + App.esc(it.teacher) + "</span>" + svg("i-star") + "<em>۵</em></div>" +
        oldHtml +
      "</div>" +
      '<div class="row-side">' +
        priceHtml +
        '<button type="button" class="row-remove" aria-label="حذف از سبد">' + svg("i-trash") + "<span>حذف</span></button>" +
      "</div>";

    $(".row-remove", row).addEventListener("click", function () {
      App.cart.remove(it.id);
      App.toast("دوره از سبد خرید حذف شد", "info");
    });
    return row;
  }

  /* ---------- empty state ---------- */
  function emptyState() {
    return App.el("div", "empty-cart",
      '<div class="ec-icon"><svg class="ic"><use href="#i-box"/></svg></div>' +
      '<h3>سبد خرید شما خالیه!</h3>' +
      '<p>هنوز هیچ دوره‌ای به سبد اضافه نکردی؛ از میان ده‌ها دوره پروژه‌محور سبزلرن انتخاب کن و همین حالا مسیرت رو شروع کن.</p>' +
      '<a href="courses.html" class="auth-submit">مشاهده دوره‌ها</a>');
  }

  /* ---------- summary ---------- */
  function renderSummary() {
    var t = App.cart.totals();

    $("#cart-count-text").textContent = App.faNum(t.count);
    $("#sum-count").textContent = App.faNum(t.count);
    $("#sum-old").textContent = App.money(t.oldTotal) + " تومان";
    $("#sum-payable").textContent = App.money(t.payable);

    /* savings from per-course discounts (old price vs current price) */
    var sRow = $("#sum-save-row");
    if (t.saved > 0) {
      sRow.classList.remove("is-hidden");
      $("#sum-save").textContent = App.money(t.saved) + " تومان";
    } else {
      sRow.classList.add("is-hidden");
    }

    var dRow = $("#sum-discount-row");
    if (t.discount > 0) {
      dRow.classList.remove("is-hidden");
      $("#sum-coupon-code").textContent = t.coupon.code;
      $("#sum-discount").textContent = "−" + App.money(t.discount) + " تومان";
    } else {
      dRow.classList.add("is-hidden");
    }

    var hasItems = t.count > 0;
    var payBtn = $("#pay-btn");
    payBtn.disabled = !hasItems;
    payBtn.classList.toggle("is-disabled", !hasItems);

    /* coupon UI */
    var applied = App.cart.coupon();
    var input = $("#coupon-input");
    var hint = $("#coupon-hint");
    if (applied) {
      input.value = applied.code;
      input.disabled = true;
      input.classList.add("is-applied");
      $("#coupon-apply").textContent = "حذف";
      $("#coupon-msg").textContent = "";
      $("#coupon-msg").className = "coupon-msg";
      hint.classList.add("is-hidden");
    } else {
      input.disabled = false;
      input.classList.remove("is-applied");
      $("#coupon-apply").textContent = "اعمال";
      hint.classList.remove("is-hidden");
    }
  }

  /* ---------- coupon ---------- */
  $("#coupon-apply").addEventListener("click", function () {
    var input = $("#coupon-input");
    var msg = $("#coupon-msg");
    if (input.disabled) { /* remove applied coupon */
      App.cart.setCoupon(null);
      input.value = "";
      App.toast("کد تخفیف حذف شد", "info");
      return;
    }
    var val = input.value.trim().toUpperCase();
    if (!val) {
      msg.textContent = "اول کد تخفیف رو وارد کن.";
      msg.className = "coupon-msg is-err is-show";
      return;
    }
    if (App.api && App.api.online()) {
      /* the server validates the code (table-backed) */
      App.api.coupon(val).then(function (res) {
        if (res.ok) {
          App.cart.setCoupon(res.data.coupon);
          App.toast("عالی! " + App.faNum(res.data.coupon.percent) + "٪ تخفیف اعمال شد 🎉", "success");
        } else {
          msg.textContent = (res.data && res.data.error) || "این کد تخفیف معتبر نیست یا منقضی شده.";
          msg.className = "coupon-msg is-err is-show";
        }
      });
      return;
    }
    if (val === "SABZ50") {
      App.cart.setCoupon({ code: "SABZ50", percent: 50 });
      App.toast("عالی! ۵۰٪ تخفیف اعمال شد 🎉", "success");
    } else {
      msg.textContent = "این کد تخفیف معتبر نیست یا منقضی شده.";
      msg.className = "coupon-msg is-err is-show";
    }
  });
  $("#coupon-input").addEventListener("input", function () {
    $("#coupon-msg").className = "coupon-msg";
  });
  $("#coupon-input").addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); $("#coupon-apply").click(); }
  });

  /* ---------- pay flow ---------- */
  $("#pay-online-btn").addEventListener("click", startOnlinePay);
  $("#pay-btn").addEventListener("click", function () {
    var t = App.cart.totals();
    if (!t.count) return;

    if (!App.auth.isAuthed()) {
      App.toast("برای پرداخت، اول وارد حسابت شو", "info");
      setTimeout(function () { location.href = "login.html?next=cart.html"; }, 900);
      return;
    }

    if (App.api && App.api.online()) {
      /* server-side checkout: order + items snapshot are created in the DB */
      var payBtn = this;
      payBtn.disabled = true;
      App.api.checkout().then(function (res) {
        payBtn.disabled = false;
        if (res.ok) {
          $("#order-code").textContent = res.data.order.code;
          openModal();
          App.toast("سفارش ثبت شد ✅", "success");
        } else {
          App.toast((res.data && res.data.error) || "ثبت سفارش ناموفق بود؛ دوباره تلاش کنید.", "error");
        }
      });
      return;
    }

    /* demo payment -> success modal */
    var orderCode = "SBZ-" + Math.floor(10000 + Math.random() * 89999);
    $("#order-code").textContent = orderCode;
    App.cart.saveOrder({
      code: orderCode,
      at: Date.now(),
      items: App.cart.items(),
      total: t.payable,
      discount: t.discount
    });
    App.cart.clear();
    openModal();
    App.toast("پرداخت با موفقیت انجام شد 🎉", "success");
  });

  /* ---------- success modal ---------- */
  var modal = $("#pay-modal");
  var lastFocus = null;
  function openModal() {
    lastFocus = document.activeElement;
    modal.classList.add("is-open");
    modal.setAttribute("aria-hidden", "false");
    App.lockScroll(true);
    /* focus the dialog once it is actually visible (visibility flips
       through a 0.3s transition, so retry after it completes) */
    var focusDialog = function () {
      var target = modal.querySelector(".auth-submit") || modal.querySelector(".modal-close-btn");
      if (target && document.activeElement !== target) {
        try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
      }
    };
    requestAnimationFrame(focusDialog);
    setTimeout(focusDialog, 360);
  }
  function closeModal() {
    modal.classList.remove("is-open");
    modal.setAttribute("aria-hidden", "true");
    App.lockScroll(false);
    renderItems();
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  $("#pay-modal-close").addEventListener("click", closeModal);
  modal.addEventListener("click", function (e) { if (e.target === modal) closeModal(); });
  document.addEventListener("keydown", function (e) {
    if (!modal.classList.contains("is-open")) return;
    if (e.key === "Escape") { closeModal(); return; }
    if (e.key === "Tab") {
      /* keep focus inside the dialog */
      var focusables = modal.querySelectorAll("a[href], button:not(:disabled)");
      if (!focusables.length) return;
      var first = focusables[0], last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  /* ---------- render all ---------- */
  function renderItems() {
    itemsBox.innerHTML = "";
    var items = App.cart.items();
    if (!items.length) {
      itemsBox.appendChild(emptyState());
      summary.classList.add("is-empty");
    } else {
      summary.classList.remove("is-empty");
      items.forEach(function (it) { itemsBox.appendChild(cartRow(it)); });
    }
    renderSummary();
  }

  App.on("cart:change", renderItems);
  App.on("auth:change", function () { App.syncHeader(); });
  /* another tab changed the cart/coupon — re-render here too */
  window.addEventListener("storage", function (e) {
    if (e.key === "sabz_cart" || e.key === "sabz_coupon") renderItems();
  });

  /* online payment via the sandbox gateway (see api/payments.py) */
  function startOnlinePay() {
    App.api.checkoutOnline().then(function (res) {
      if (!res.ok) {
        App.toast((res.data && res.data.error) || "ثبت سفارش ناموفق بود.", "error");
        return;
      }
      var order = res.data.order;
      App.api.payInit(order.code).then(function (r2) {
        if (r2.ok && r2.data.redirect) {
          location.href = r2.data.redirect;
        } else {
          App.toast((r2.data && r2.data.error) || "اتصال به درگاه ناموفق بود.", "error");
        }
      });
    });
  }

  /* returning from the sandbox gateway */
  var q = new URLSearchParams(location.search);
  if (q.get("paid")) {
    App.api.payStatus(q.get("paid")).then(function (res) {
      if (res.ok) {
        $("#order-code").textContent = res.data.order ? res.data.order.code : "—";
        openModal();
        App.toast("پرداخت با موفقیت انجام شد 🎉", "success");
      }
    });
  } else if (q.get("canceled")) {
    App.toast("پرداخت لغو شد؛ سفارش در حالت انتظار است و از پنل کاربری می‌توانید ادامه دهید.", "info");
  }

  document.addEventListener("DOMContentLoaded", function () {
    App.syncHeader();
    renderItems();
  });
})();
