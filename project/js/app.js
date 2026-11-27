/* =====================================================
   SabzLearn Clone — App Core (auth + cart + toasts)
   Shared by index.html, cart.html and login.html
   ===================================================== */
(function () {
  "use strict";

  var App = (window.App = {});
  App.VERSION = "v5.0";

  var LS_USER = "sabz_user";
  var LS_CART = "sabz_cart";
  var LS_COUPON = "sabz_coupon";
  var LS_ORDERS = "sabz_orders";

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  App.$ = $;
  App.$$ = $$;

  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  }
  App.el = el;

  /* Latin digits -> Persian digits */
  function faNum(n) {
    var fa = "۰۱۲۳۴۵۶۷۸۹";
    return String(n).replace(/\d/g, function (d) { return fa[+d]; });
  }
  /* Persian/Arabic digits -> Latin digits */
  function enNum(s) {
    return String(s)
      .replace(/[۰-۹]/g, function (d) { return String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)); })
      .replace(/[٠-٩]/g, function (d) { return String("٠١٢٣٤٥٦٧٨٩".indexOf(d)); });
  }
  App.faNum = faNum;
  App.enNum = enNum;

  /* "۰۹۱۲ ۳۴۵ ۶۷۸۹" / "+98 912…" / "912…"  ->  "09123456789"  (or "" when invalid) */
  App.normalizePhone = function (v) {
    var raw = enNum(v).replace(/\D/g, "");
    if (raw.indexOf("0098") === 0 && raw.length === 14) raw = raw.slice(4);
    else if (raw.indexOf("98") === 0 && raw.length === 12) raw = raw.slice(2);
    if (raw.length === 10 && raw.charAt(0) === "9") raw = "0" + raw;
    return /^09\d{9}$/.test(raw) ? raw : "";
  };
  App.isEmail = function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || "").trim()); };

  /* money with Persian thousands separator */
  function money(n) {
    return faNum(String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "٬"));
  }
  App.money = money;

  /* escape user-generated text before it goes through innerHTML */
  function esc(s) {
    return String(s === undefined || s === null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }
  App.esc = esc;

  function readJSON(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v === null || v === undefined ? fallback : v; }
    catch (e) { return fallback; }
  }
  /* writing can throw when the browser blocks storage (private mode,
     "block all cookies") — never let that silently kill a signup */
  var storageWarned = false;
  function writeJSON(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
      return true;
    } catch (e) {
      if (!storageWarned && App.toast) {
        storageWarned = true;
        App.toast("ذخیره‌سازی مرورگر غیرفعاله (حالت ناشناس یا کوکی‌های مسدود) — اطلاعات ذخیره نمی‌شه!", "error");
      }
      return false;
    }
  }
  App.storageOk = function () {
    try { localStorage.setItem("sabz_probe", "1"); localStorage.removeItem("sabz_probe"); return true; }
    catch (e) { return false; }
  };

  /* public wrappers around the guarded storage helpers (dashboard etc.) */
  App.store = {
    get: readJSON,
    set: writeJSON,
    remove: function (key) { try { localStorage.removeItem(key); } catch (e) { /* storage blocked */ } }
  };

  /* identity used to scope per-account data (orders, tickets, wallet…) */
  function currentUid() {
    var u = readJSON(LS_USER, null);
    return u ? (u.phone || u.gmail || u.email || "") : "";
  }

  /* orders of the signed-in account. Orders saved before accounts were
     scoped have no uid and stay visible to everyone (legacy data). */
  App.orders = function () {
    var uid = currentUid();
    return readJSON(LS_ORDERS, []).filter(function (o) { return !o.uid || o.uid === uid; });
  };

  /* courses owned via *completed* orders — a pending (awaiting payment)
     or canceled order must never flip the UI into "you own this" */
  App.ownedCourses = function () {
    var map = {};
    App.orders().forEach(function (o) {
      if (o.status === "pending" || o.status === "canceled") return;
      (o.items || []).forEach(function (it) { map[it.id] = it; });
    });
    return Object.keys(map).map(function (k) { return map[k]; });
  };
  App.ownsCourse = function (id) {
    return App.ownedCourses().some(function (it) { return it.id === id; });
  };

  /* simple event bus */
  var listeners = {};
  App.on = function (evt, fn) { (listeners[evt] = listeners[evt] || []).push(fn); };
  App.emit = function (evt, data) {
    (listeners[evt] || []).forEach(function (fn) {
      try { fn(data); } catch (e) { if (window.console) console.error("[App] listener for '" + evt + "' failed:", e); }
    });
    window.dispatchEvent(new CustomEvent("app:" + evt, { detail: data }));
  };

  /* =====================================================
     AUTH STORE v2
     Registry (sabz_users_v2): every created account, persistent:
       {phone?, gmail?, name, email, bio, avatarColor, passHash,
        provider: 'phone'|'gmail', since, settings:{deals,sms}}
     Session (sabz_user): the logged-in user, rebuilt from the registry
     record on every save — so edits and logins always agree.
     Passwords are demo-hashed locally (djb2 + salt); this is a static
     build with no backend, nothing ever leaves the browser.
     Legacy registry (sabz_users: {phone: name}) migrates automatically.
     ===================================================== */
  var LS_REGISTRY = "sabz_users_v2";

  function hashPass(p) {
    var s = "sabz~" + String(p);
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return "h" + h.toString(36);
  }

  /* avatar palette (account page picker + header chips stay in sync) */
  App.AVATAR_COLORS = ["#29b367", "#2f8ded", "#8e44ad", "#e67e22", "#e25563", "#16a3a3"];

  App.auth = {
    user: function () { return readJSON(LS_USER, null); },
    uid: currentUid,
    isAuthed: function () { return !!App.auth.user(); },

    /* ---- registry ---- */
    registry: function () {
      var v2 = readJSON(LS_REGISTRY, null);
      if (v2 === null) {
        var legacy = readJSON("sabz_users", null);
        if (legacy && !Array.isArray(legacy)) {
          v2 = Object.keys(legacy).map(function (ph) {
            return { phone: ph, name: legacy[ph], provider: "phone", passHash: null, since: Date.now() };
          });
        } else v2 = [];
      }
      return Array.isArray(v2) ? v2 : [];
    },
    findByPhone: function (phone) {
      if (!phone) return null; /* never match records without a phone */
      var u = App.auth.registry().filter(function (r) { return r.phone === phone; })[0];
      return u || null;
    },
    findByGmail: function (gmail) {
      var g = String(gmail || "").toLowerCase();
      var u = App.auth.registry().filter(function (r) { return (r.gmail || "") === g; })[0];
      return u || null;
    },
    findByEmail: function (email) {
      var e = String(email || "").trim().toLowerCase();
      if (!e) return null;
      return App.auth.registry().filter(function (r) {
        return (r.email || "").toLowerCase() === e || (r.gmail || "") === e;
      })[0] || null;
    },
    /* phone or email -> registry record (or null) */
    findByIdentity: function (value) {
      var v = String(value || "").trim();
      if (App.isEmail(v)) return App.auth.findByEmail(v);
      var p = App.normalizePhone(v);
      return p ? App.auth.findByPhone(p) : null;
    },
    upsert: function (patch) {
      var list = App.auth.registry();
      var idx = -1;
      for (var i = 0; i < list.length; i++) {
        if (patch.phone && list[i].phone === patch.phone) { idx = i; break; }
        if (patch.gmail && list[i].gmail && list[i].gmail === String(patch.gmail).toLowerCase()) { idx = i; break; }
        /* email-only accounts (registration is email-only now) */
        if (!patch.phone && !patch.gmail && patch.email && (list[i].email || "") === String(patch.email).toLowerCase()) { idx = i; break; }
      }
      var rec;
      if (idx > -1) {
        rec = Object.assign({}, list[idx], patch);
        list[idx] = rec;
      } else {
        rec = Object.assign(
          { provider: "phone", email: "", bio: "", avatarColor: 0, passHash: null,
            settings: { deals: true, sms: true }, since: Date.now() },
          patch
        );
        if (rec.gmail) rec.gmail = String(rec.gmail).toLowerCase();
        list.push(rec);
      }
      writeJSON(LS_REGISTRY, list);
      return rec;
    },

    /* session save: upsert the registry, rebuild the session from the record */
    save: function (user) {
      var rec = App.auth.upsert(user);
      var session = {
        phone: rec.phone || null,
        gmail: rec.gmail || null,
        name: rec.name,
        email: rec.email || "",
        bio: rec.bio || "",
        avatarColor: rec.avatarColor || 0,
        provider: rec.provider || "phone",
        since: rec.since || Date.now(),
        settings: rec.settings || { deals: true, sms: true },
        hasPassword: !!(rec.passHash),
        isStaff: !!rec.isStaff
      };
      writeJSON(LS_USER, session);
      App.emit("auth:change", session);
      App.syncHeader();
      return session;
    },
    /* partial profile update (name/email/bio/avatar/settings/…) —
       merged into the current session first so the registry record
       keeps its identifier (phone/gmail) and is updated in place */
    update: function (patch) {
      var base = App.auth.user() || {};
      return App.auth.save(Object.assign({}, base, patch));
    },

    logout: function () {
      /* with the Django backend up, revoke the server session too */
      if (App.api && App.api.online()) App.api.logout();
      localStorage.removeItem(LS_USER);
      App.emit("auth:change", null);
      App.syncHeader();
      App.toast("از حساب کاربری خارج شدید", "info");
    },
    nameFor: function (phone) {
      var u = App.auth.findByPhone(phone);
      return u ? u.name : null;
    },
    /* ---- credentials ---- */
    hasPassword: function (phone) {
      var u = App.auth.findByPhone(phone);
      return !!(u && u.passHash);
    },
    checkPassword: function (phone, pass) {
      var u = App.auth.findByPhone(phone);
      return !!(u && u.passHash && u.passHash === hashPass(pass));
    },
    setPassword: function (phone, pass) {
      App.auth.upsert({ phone: phone, passHash: hashPass(pass) });
    },
    /* identity-generic variants (phone OR gmail/email accounts) so the
       profile works for every account type */
    hasPasswordFor: function (ident) {
      var u = App.auth.findByIdentity(ident);
      return !!(u && u.passHash);
    },
    checkPasswordFor: function (ident, pass) {
      var u = App.auth.findByIdentity(ident);
      return !!(u && u.passHash && u.passHash === hashPass(pass));
    },
    setPasswordFor: function (ident, pass) {
      var u = App.auth.findByIdentity(ident);
      if (!u) return false;
      var patch = { passHash: hashPass(pass) };
      if (u.phone) patch.phone = u.phone;
      else patch.gmail = u.gmail;
      App.auth.upsert(patch);
      return true;
    },
    /* ---- account deletion (demo: local only) ---- */
    removeAccount: function (ident) {
      var list = App.auth.registry().filter(function (u) {
        return !(ident.phone && u.phone === ident.phone) &&
               !(ident.gmail && u.gmail === ident.gmail);
      });
      writeJSON(LS_REGISTRY, list);
    }
  };

  /* =====================================================
     CART STORE
     ===================================================== */
  App.cart = {
    items: function () { return readJSON(LS_CART, []); },
    count: function () { return App.cart.items().length; },
    has: function (id) { return App.cart.items().some(function (it) { return it.id === id; }); },
    add: function (item) {
      var items = App.cart.items();
      if (items.some(function (it) { return it.id === item.id; })) return false;
      items.push(item);
      writeJSON(LS_CART, items);
      App.emit("cart:change", { action: "add", item: item });
      return true;
    },
    remove: function (id) {
      var items = App.cart.items().filter(function (it) { return it.id !== id; });
      writeJSON(LS_CART, items);
      App.emit("cart:change", { action: "remove", id: id });
    },
    clear: function () {
      localStorage.removeItem(LS_CART);
      localStorage.removeItem(LS_COUPON);
      App.emit("cart:change", { action: "clear" });
    },
    /* totals: oldTotal (list prices), total (after course discounts), saved amount */
    totals: function () {
      var items = App.cart.items();
      var oldTotal = 0, total = 0;
      items.forEach(function (it) {
        oldTotal += it.oldPriceNum || it.priceNum || 0;
        total += it.priceNum || 0;
      });
      var coupon = readJSON(LS_COUPON, null);
      var discount = 0;
      /* coupon percent comes from the coupon object (server-backed when the
         Django backend is running; "SABZ50" stays the offline demo code) */
      if (coupon && total > 0) {
        var pct = +coupon.percent || 0;
        if (!pct && coupon.code === "SABZ50") pct = 50;
        if (pct > 0 && pct <= 100) discount = Math.floor(total * pct / 100);
      }
      return { count: items.length, oldTotal: oldTotal, total: total, saved: Math.max(0, oldTotal - total), discount: discount, payable: total - discount, coupon: coupon };
    },
    coupon: function () { return readJSON(LS_COUPON, null); },
    setCoupon: function (c) {
      if (c) writeJSON(LS_COUPON, c); else localStorage.removeItem(LS_COUPON);
      App.emit("cart:change", { action: "coupon" });
    },
    saveOrder: function (order) {
      var orders = readJSON(LS_ORDERS, []);
      order.uid = currentUid();
      orders.unshift(order);
      writeJSON(LS_ORDERS, orders);
    }
  };

  /* =====================================================
     SHARED COURSE CARD (home / products / teacher / related)
     opts.reveal — add reveal-on-scroll class (home)
     opts.slide  — mark as carousel slide
     opts.linkTeacher — wrap teacher row in a teacher-page link
     ===================================================== */
  var IMG_BASE = "assets/img/";

  function bindAddCart(card, course) {
    var btn = card.querySelector(".add-cart");
    if (!btn) return;
    btn.addEventListener("click", function () {
      if (App.cart.has(course.id)) {
        location.href = "cart.html";
        return;
      }
      var added = App.cart.add({
        id: course.id, title: course.title, cover: course.cover, teacher: course.teacher, avatar: course.avatar,
        price: course.price, priceNum: course.priceNum, oldPriceNum: course.oldPriceNum, off: course.off, free: !!course.free
      });
      if (added) App.toast("به سبد خرید اضافه شد ✓", "success");
      syncCardState(card, course.id);
    });
    syncCardState(card, course.id);
  }

  function syncCardState(card, id) {
    var btn = card.querySelector(".add-cart");
    if (!btn) return;
    var inCart = App.cart.has(id);
    btn.classList.toggle("is-in", inCart);
    var label = btn.querySelector(".ac-label");
    if (label) label.textContent = inCart ? "در سبد خرید شماست" : "افزودن به سبد خرید";
  }

  /* keep every rendered card in sync when the cart changes elsewhere */
  App.on("cart:change", function () {
    document.querySelectorAll(".course-card[data-id]").forEach(function (card) {
      syncCardState(card, card.getAttribute("data-id"));
    });
  });

  /* course card (reference layout: cover · title · desc · teacher/rating · price)
     opts.reveal      — reveal-on-scroll class (home)
     opts.slide       — mark as carousel slide
     opts.linkTeacher — false: teacher row is not a link
     opts.cart        — true: add the "add to cart" button (off by default,
                        like the reference; the course page has the buy box) */
  App.courseCard = function (c, opts) {
    opts = opts || {};
    var price = c.free
      ? '<b class="price is-free">رایگان</b>'
      : '<b class="price">' + c.price + ' <small>تومان</small></b>';
    var teacherRow =
      '<div class="t-name"><img src="' + IMG_BASE + c.avatar + '" alt="" width="26" height="26" loading="lazy" decoding="async"><span>' + esc(c.teacher) + "</span></div>" +
      '<div class="t-rate"><span>' + c.rate + '</span><svg class="ic" aria-hidden="true"><use href="#i-star"/></svg></div>';

    var card = App.el("article", "course-card" + (opts.reveal ? " reveal" : "") + (opts.slide ? " is-slide" : ""));
    card.setAttribute("data-id", c.id);
    card.innerHTML =
      '<a href="course.html?id=' + c.id + '" class="cover" aria-label="' + esc(c.title) + '" tabindex="-1">' +
        '<img src="' + (c.cover && c.cover.indexOf("/") === 0 ? c.cover : IMG_BASE + c.cover) + '" alt="' + esc(c.title) + '" width="272" height="150" loading="lazy" decoding="async">' +
      "</a>" +
      '<a href="course.html?id=' + c.id + '" class="c-title">' + esc(c.title) + "</a>" +
      '<p class="c-desc">' + esc(c.desc) + "</p>" +
      (opts.linkTeacher === false
        ? '<div class="c-teacher">' + teacherRow + "</div>"
        : '<a href="teacher.html?t=' + c.teacherSlug + '" class="c-teacher">' + teacherRow + "</a>") +
      '<div class="c-bottom">' +
        '<div class="students" title="تعداد دانشجو"><svg class="ic" aria-hidden="true"><use href="#i-user"/></svg><span>' + c.students + "</span></div>" +
        '<div class="price-block">' +
          '<div class="p-tags"><s>' + c.oldPrice + '</s><span class="pill-off">' + c.off + "</span></div>" +
          '<div class="p-price">' + price + '<span class="off-label">تخفیف</span></div>' +
        "</div>" +
      "</div>" +
      (opts.cart
        ? '<button type="button" class="add-cart">' +
            '<svg class="ic ac-icon-add" aria-hidden="true"><use href="#i-plus"/></svg>' +
            '<svg class="ic ac-icon-cart" aria-hidden="true"><use href="#i-cart"/></svg>' +
            '<span class="ac-label">افزودن به سبد خرید</span>' +
          "</button>"
        : "");

    if (opts.cart) bindAddCart(card, c);
    return card;
  };

  /* =====================================================
     TOASTS
     ===================================================== */
  var toastWrap = null;
  App.toast = function (msg, type) {
    type = type || "success";
    if (!toastWrap) {
      toastWrap = el("div", "toast-wrap");
      toastWrap.setAttribute("role", "status");
      toastWrap.setAttribute("aria-live", "polite");
      document.body.appendChild(toastWrap);
    }
    var icons = { success: "i-check", error: "i-alert", info: "i-info" };
    var t = el("div", "toast toast-" + type,
      '<span class="toast-ic"><svg class="ic"><use href="#' + (icons[type] || "i-check") + '"/></svg></span>' +
      '<span class="toast-msg"></span>');
    $(".toast-msg", t).textContent = msg;
    toastWrap.appendChild(t);
    requestAnimationFrame(function () { t.classList.add("show"); });
    setTimeout(function () {
      t.classList.remove("show");
      setTimeout(function () { t.remove(); }, 350);
    }, 3400);
  };

  /* scroll lock helper */
  var lockCount = 0;
  App.lockScroll = function (lock) {
    lockCount += lock ? 1 : -1;
    if (lockCount < 0) lockCount = 0;
    document.documentElement.style.overflow = lockCount ? "hidden" : "";
    document.body.style.overflow = lockCount ? "hidden" : "";
  };

  /* =====================================================
     HEADER SYNC (login button <-> user chip, cart badge)
     ===================================================== */
  /* close any open user dropdown when clicking outside (bound once;
     syncHeader runs on every cart change and must not stack listeners) */
  document.addEventListener("click", function (e) {
    var drop = document.querySelector(".user-drop.is-open");
    if (drop && !drop.contains(e.target)) {
      drop.classList.remove("is-open");
      var chip = document.querySelector(".user-btn.is-open");
      if (chip) { chip.classList.remove("is-open"); chip.setAttribute("aria-expanded", "false"); }
    }
  });

  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    var chip = document.querySelector(".user-btn.is-open");
    var drop = document.querySelector(".user-drop.is-open");
    if (drop) drop.classList.remove("is-open");
    if (chip) { chip.classList.remove("is-open"); chip.setAttribute("aria-expanded", "false"); chip.focus(); }
  });

  var lastAuthSig = null;
  App.syncHeader = function () {
    /* --- auth side (re-rendered only when the session changed, so an
           open dropdown isn't closed by every cart update) --- */
    var authBox = $(".js-auth");
    var curUser = App.auth.user();
    var sig = curUser ? [curUser.name, curUser.phone, curUser.email, curUser.avatarColor, curUser.isStaff].join("|") : "";
    if (authBox && (sig !== lastAuthSig || !authBox.firstChild)) {
      lastAuthSig = sig;
      var user = curUser;
      if (user) {
        var initial = (user.name || "د").trim().charAt(0);
        var acolor = App.AVATAR_COLORS[(user.avatarColor || 0) % App.AVATAR_COLORS.length];
        authBox.innerHTML =
          '<button type="button" class="icon-btn user-btn is-authed" id="user-chip" aria-haspopup="true" aria-expanded="false" aria-controls="user-drop" aria-label="منوی کاربری">' +
            '<span class="uc-avatar" style="background:' + acolor + '">' + esc(initial) + "</span>" +
          "</button>" +
          '<div class="user-drop" id="user-drop">' +
            '<div class="ud-head"><span class="uc-avatar" style="background:' + acolor + '">' + esc(initial) + '</span><div class="ud-info"><b class="ud-name"></b><span class="ud-phone" dir="ltr"></span></div></div>' +
            '<a href="account.html" class="ud-item"><svg class="ic" aria-hidden="true"><use href="#i-d-home"/></svg>پنل کاربری</a>' +
            (user.isStaff ? '<a href="' + App.api.ADMIN_PAGE + '" class="ud-item is-admin"><svg class="ic" aria-hidden="true"><use href="#i-shield"/></svg>مدیریت سایت</a>' : "") +
            '<a href="account.html#courses" class="ud-item"><svg class="ic" aria-hidden="true"><use href="#i-d-bolt"/></svg>دوره‌های من</a>' +
            '<a href="account.html#tickets" class="ud-item"><svg class="ic" aria-hidden="true"><use href="#i-d-mail"/></svg>تیکت‌ها</a>' +
            '<a href="cart.html" class="ud-item"><svg class="ic" aria-hidden="true"><use href="#i-cart"/></svg>سبد خرید</a>' +
            '<button type="button" class="ud-item ud-logout"><svg class="ic" aria-hidden="true"><use href="#i-out"/></svg>خروج از حساب</button>' +
          "</div>";
        $(".ud-name", authBox).textContent = user.name;
        /* show email / gmail for linked accounts, else the phone */
        $(".ud-phone", authBox).textContent = user.phone ? faNum(user.phone) : (user.email || user.gmail || "");
        $(".ud-logout", authBox).addEventListener("click", function () {
          App.auth.logout();
        });
        var chip = $("#user-chip", authBox);
        var drop = $("#user-drop", authBox);
        chip.addEventListener("click", function (e) {
          e.stopPropagation();
          var open = drop.classList.toggle("is-open");
          chip.classList.toggle("is-open", open);
          chip.setAttribute("aria-expanded", open ? "true" : "false");
        });
      } else {
        authBox.innerHTML = '<a href="login.html" class="icon-btn user-btn" aria-label="ورود | ثبت نام" title="ورود | ثبت نام"><svg class="ic" aria-hidden="true"><use href="#i-user"/></svg></a>';
      }
    }

    /* --- cart badge --- */
    var badge = $(".cart-badge");
    var cartBtn = $(".cart-btn");
    if (badge) {
      var n = App.cart.count();
      badge.textContent = faNum(n);
      badge.classList.toggle("is-show", n > 0);
    }
    if (cartBtn) {
      cartBtn.classList.remove("bump");
      void cartBtn.offsetWidth; /* reflow to restart animation */
      if (App.cart.count() > 0) cartBtn.classList.add("bump");
    }
  };

  /* keep multiple tabs in sync */
  window.addEventListener("storage", function (e) {
    if (e.key === LS_USER || e.key === LS_CART || e.key === LS_COUPON) App.syncHeader();
  });

  document.addEventListener("DOMContentLoaded", function () {
    App.syncHeader();
    /* keep badge + button states fresh on every cart mutation */
    App.on("cart:change", function () { App.syncHeader(); });
  });
})();
