/* =====================================================
   SabzLearn — API Bridge (frontend ⇄ Django backend)
   -----------------------------------------------------
   Load order: icons.js -> data.js -> app.js -> api.js -> page script

   The page scripts keep their synchronous localStorage rendering.
   This bridge:
     • pings /api/ping/ — when the Django server is reachable it
       becomes the source of truth for all user data;
     • mirrors server data into the same localStorage caches the
       pages already read (orders, cart, wallet, tickets, Q&A,
       likes, comments, session) and re-emits the app events, so
       every page re-renders with fresh data automatically;
     • every mutation (cart, coupon, orders, tickets, …) is also
       sent to the server — fire-and-forget, the UI never blocks;
     • when the backend is NOT reachable everything falls back to
       the original 100% offline demo behaviour.

   API base: same origin "/api" (Django serves the frontend too).
   Override:  localStorage["sabz_api_base"] = "http://localhost:8000/api"
   ===================================================== */
(function () {
  "use strict";
  var App = window.App;
  if (!App) return;

  var LS_TOKEN = "sabz_token";
  var LS_ONLINE_HINT = "sabz_api_online";
  var LS_USER = "sabz_user";
  var LS_ORDERS = "sabz_orders";
  var LS_CART = "sabz_cart";
  var LS_COUPON = "sabz_coupon";

  /* same-origin by default (Django serves the frontend too);
     file:// pages talk to the default dev server port instead */
  var BASE = "/api";
  try {
    if (location.protocol === "file:") BASE = "http://localhost:8000/api";
    var override = localStorage.getItem("sabz_api_base");
    if (override) BASE = String(override).replace(/\/+$/, "");
  } catch (e) { /* storage blocked */ }

  var online = false;
  var token = "";
  try { token = localStorage.getItem(LS_TOKEN) || ""; } catch (e) { /* ignore */ }

  /* ---------------- low-level request ---------------- */
  function req(method, path, body, useToken, timeoutMs) {
    var headers = { "Content-Type": "application/json" };
    if (useToken !== false && token) headers["Authorization"] = "Token " + token;
    /* admin endpoints validate the cookie session only with this custom
       header present (SameSite=Strict + custom header = CSRF-safe) */
    if (path.indexOf("/admin") === 0) headers["X-Sabz-Admin"] = "1";
    /* shared CGI hosts can be slow to spawn the interpreter — never abort
       mid-auth: the critical flows get a longer window (default 12s) */
    var limit = timeoutMs || 12000;
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, limit) : null;
    return fetch(BASE + path, {
      method: method,
      headers: headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      if (timer) clearTimeout(timer);
      return r.json().catch(function () { return {}; }).then(function (data) {
        return { ok: !!(data && data.ok), status: r.status, data: data || {} };
      });
    }).catch(function () {
      if (timer) clearTimeout(timer);
      return { ok: false, status: 0, data: {}, network: true };
    });
  }

  function markOnline() {
    if (!online) online = true;
    try { localStorage.setItem(LS_ONLINE_HINT, "1"); } catch (e) { /* ignore */ }
  }
  function hintOnline() {
    try { return localStorage.getItem(LS_ONLINE_HINT) === "1"; } catch (e) { return false; }
  }

  /* ---------------- Jalali short date (for server timestamps) ---------------- */
  function jShort(ms) {
    try {
      return new Intl.DateTimeFormat("fa-IR-u-ca-persian", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
    } catch (e) { return new Date(ms).toLocaleDateString("fa-IR"); }
  }
  function toMs(v) { return typeof v === "number" ? v : (new Date(v).getTime() || 0); }

  /* ---------------- cache writers (server -> localStorage) ---------------- */
  function uidOr(value) {
    var u = App.auth.user();
    return (u && (u.phone || u.email)) || value || "";
  }

  function applySession(user) {
    var session = {
      phone: user.phone || null,
      name: user.name,
      email: user.email || "",
      bio: user.bio || "",
      avatarColor: user.avatarColor || 0,
      provider: user.provider || "phone",
      since: user.since || Date.now(),
      settings: user.settings || { deals: true, sms: true },
      hasPassword: !!user.hasPassword,
      isStaff: !!user.isStaff
    };
    App.store.set(LS_USER, session);
    App.syncHeader();
    App.emit("auth:change", session);
    App.emit("me:sync", session);
    return session;
  }

  function applyOrders(orders) {
    var uid = App.auth.uid() || "";
    var list = (orders || []).map(function (o) {
      return {
        code: o.code, at: toMs(o.at), total: o.total || 0, discount: o.discount || 0, uid: uid,
        /* server orders carry a status; legacy offline ones are paid */
        status: o.status || "paid",
        items: (o.items || []).map(function (it) {
          return {
            id: it.id, title: it.title, cover: it.cover, teacher: it.teacher, avatar: it.avatar,
            price: it.price, priceNum: it.priceNum, oldPriceNum: it.oldPriceNum, off: it.off, free: !!it.free
          };
        })
      };
    });
    App.store.set(LS_ORDERS, list);
    App.emit("orders:change");
  }

  function applyCart(items, coupon) {
    App.store.set(LS_CART, items || []);
    if (coupon && coupon.code) App.store.set(LS_COUPON, { code: coupon.code, percent: coupon.percent });
    else App.store.remove(LS_COUPON);
    App.emit("cart:change", { action: "sync" });
  }

  function applyWallet(data) {
    var uid = App.auth.uid();
    if (!uid) return;
    App.store.set("sabz_wallet_" + uid, data.balance || 0);
    App.store.set("sabz_tx_" + uid, (data.txs || []).map(function (t) {
      return { id: t.id, at: toMs(t.at), amount: t.amount, kind: t.kind || "topup" };
    }));
    App.emit("wallet:sync");
  }

  function applyTickets(tickets) {
    var uid = App.auth.uid();
    if (!uid) return;
    var list = (tickets || []).map(function (t) {
      return {
        id: t.id, subject: t.subject, dept: t.dept, prio: t.prio,
        course: t.course || "", status: t.status, at: toMs(t.at),
        messages: (t.messages || []).map(function (m) { return { at: toMs(m.at), text: m.text }; })
      };
    });
    App.store.set("sabz_tk_" + uid, list);
    App.emit("tickets:sync");
  }

  function applyQuestions(questions) {
    var uid = App.auth.uid();
    if (!uid) return;
    var list = (questions || []).map(function (q) {
      return { id: q.id, course: q.course || "", title: q.title, text: q.text, at: toMs(q.at) };
    });
    App.store.set("sabz_qa_" + uid, list);
    App.emit("qa:sync");
  }

  function applyLicenses(licenses) {
    var uid = App.auth.uid();
    if (!uid) return;
    App.store.set("sabz_lic_" + uid, (licenses || []).map(function (l) {
      return { id: l.id, course: l.course || "", title: l.title, cover: l.cover || "", status: l.status || "active", at: toMs(l.at) };
    }));
    App.emit("licenses:sync");
  }

  function applyLikes(ids) {
    var uid = App.auth.uid();
    if (!uid) return;
    try {
      var kill = [], i, k;
      for (i = 0; i < localStorage.length; i++) {
        k = localStorage.key(i);
        if (k && k.indexOf("sabz_like_") === 0 && localStorage.getItem(k) === uid) kill.push(k);
      }
      kill.forEach(function (k) { localStorage.removeItem(k); });
      (ids || []).forEach(function (id) {
        localStorage.setItem("sabz_like_" + id, uid);
      });
      App.emit("likes:change");
    } catch (e) { /* storage blocked */ }
  }

  function applyComments(courseId, comments) {
    /* server list = seeded demo reviews + the user's comments */
    var list = (comments || []).map(function (c) {
      return { name: c.name, text: c.text, at: jShort(toMs(c.at)) };
    });
    App.store.set("sabz_comments_" + courseId, list);
    App.emit("comments:change", { course: courseId });
  }

  /* ---------------- the sync engine ---------------- */
  var pulling = false;
  function pull(what) {
    if (!online || pulling) return Promise.resolve();
    pulling = true;
    var jobs = [];

    if (token) {
      jobs.push(req("GET", "/me/").then(function (res) {
        if (res.status === 401) {           /* expired/revoked token */
          clearToken();
          App.store.remove(LS_USER);
          App.syncHeader();
          App.emit("auth:change", null);
          return;
        }
        if (res.ok) applySession(res.data.user);
      }));
      if (!what || what.orders) jobs.push(req("GET", "/orders/").then(function (res) { if (res.ok) applyOrders(res.data.orders); }));
      if (!what || what.cart) jobs.push(req("GET", "/cart/").then(function (res) { if (res.ok) applyCart(res.data.items, res.data.coupon); }));
      if (!what || what.wallet) jobs.push(req("GET", "/wallet/").then(function (res) { if (res.ok) applyWallet(res.data); }));
      if (!what || what.tickets) jobs.push(req("GET", "/tickets/").then(function (res) { if (res.ok) applyTickets(res.data.tickets); }));
      if (!what || what.questions) jobs.push(req("GET", "/questions/").then(function (res) { if (res.ok) applyQuestions(res.data.questions); }));
      if (!what || what.licenses) jobs.push(req("GET", "/licenses/").then(function (res) { if (res.ok) applyLicenses(res.data.licenses); }));
      if (!what || what.likes) jobs.push(req("GET", "/likes/").then(function (res) { if (res.ok) applyLikes(res.data.ids); }));
    }
    return Promise.all(jobs).then(function () { pulling = false; }, function () { pulling = false; });
  }

  function clearToken() {
    token = "";
    try { localStorage.removeItem(LS_TOKEN); } catch (e) { /* ignore */ }
  }

  /* ---------------- public API ---------------- */
  var api = {
    online: function () { return online; },
    hintOnline: hintOnline,
    whenReady: whenReady,
    ping: function () { return req("GET", "/ping/", undefined, false, 15000); },
    catalog: function () { return req("GET", "/catalog/", undefined, false, 20000); },
    base: function () { return BASE; },
    token: function () { return token; },

    /* --- session --- */
    setSession: function (newToken, user) {
      token = String(newToken || "");
      try { localStorage.setItem(LS_TOKEN, token); } catch (e) { /* ignore */ }
      applySession(user);
      pull();
    },
    wipeSession: function () {
      clearToken();
      App.store.remove(LS_USER);
      App.syncHeader();
      App.emit("auth:change", null);
    },

    /* --- auth --- */
    requestCode: function (identity, purpose) {
      return req("POST", "/auth/request-code/", { identity: identity, purpose: purpose || "login" }, false, 25000);
    },
    verifyCode: function (identity, code, purpose, profile) {
      var body = { identity: identity, code: code, purpose: purpose || "login" };
      if (profile) body.profile = profile;
      return req("POST", "/auth/verify/", body, false, 25000);
    },
    loginPassword: function (identity, password) {
      return req("POST", "/auth/login/", { identity: identity, password: password }, false, 25000);
    },
    resetPassword: function (identity, resetToken, password) {
      return req("POST", "/auth/reset-password/", { identity: identity, reset_token: resetToken, password: password }, false, 25000);
    },
    logout: function () {
      var t = token;
      clearToken();
      if (!online || !t) return Promise.resolve({ ok: true });
      return req("POST", "/auth/logout/", {}, false);
    },

    /* --- profile --- */
    saveProfile: function (patch) {
      return req("PATCH", "/me/", patch).then(function (res) {
        if (res.ok && res.data.user) applySession(res.data.user); /* refresh cache + UI */
        return res;
      });
    },
    changePassword: function (current, password) {
      var body = { password: password };
      if (current) body.current = current;
      return req("POST", "/me/password/", body);
    },
    notify: function (key) { return req("POST", "/me/notify/", { key: key }); },
    deleteAccount: function () { return req("DELETE", "/me/"); },

    /* --- likes / comments --- */
    setLike: function (courseId, liked) {
      return req("POST", "/likes/", { course_id: courseId, liked: !!liked });
    },
    loadComments: function (courseId) {
      return req("GET", "/courses/" + encodeURIComponent(courseId) + "/comments/").then(function (res) {
        if (res.ok) applyComments(courseId, res.data.comments);
        return res;
      });
    },
    addComment: function (courseId, text) {
      return req("POST", "/courses/" + encodeURIComponent(courseId) + "/comments/", { text: text }).then(function (res) {
        if (res.ok) applyComments(courseId, res.data.comments);
        return res;
      });
    },

    /* --- cart / coupon / orders --- */
    checkout: function () {
      return req("POST", "/orders/", {}).then(function (res) {
        pull({ orders: true, cart: true });
        return res;
      });
    },
    enrollFree: function (courseId) {
      return req("POST", "/enroll-free/", { course_id: courseId }).then(function (res) {
        pull({ orders: true });
        return res;
      });
    },
    coupon: function (code) {
      if (code) return req("POST", "/coupon/", { code: code });
      return req("DELETE", "/coupon/");
    },

    /* --- wallet (recharge runs through the payment gateway; the
           balance is credited only after the verified callback) --- */
    topup: function (amount) {
      return req("POST", "/wallet/topup/", { amount: amount });
    },

    /* --- orders: cancel a pending order (+ its open payment) --- */
    orderCancel: function (code) {
      return req("POST", "/orders/" + encodeURIComponent(code) + "/cancel/", {}).then(function (res) {
        if (res.ok) pull({ orders: true });
        return res;
      });
    },

    /* --- tickets --- */
    newTicket: function (v) {
      return req("POST", "/tickets/", {
        subject: v.tsubject, dept: v.tdept, prio: v.tprio, course: v.tcourse, message: v.tmsg
      }).then(function (res) {
        if (res.ok) pull({ tickets: true });
        return res;
      });
    },
    ticketReply: function (id, text) {
      return req("POST", "/tickets/" + encodeURIComponent(id) + "/reply/", { text: text }).then(function (res) {
        if (res.ok) pull({ tickets: true });
        return res;
      });
    },
    ticketStatus: function (id, action) {
      return req("POST", "/tickets/" + encodeURIComponent(id) + "/" + action + "/").then(function (res) {
        if (res.ok) pull({ tickets: true });
        return res;
      });
    },
    ticketDelete: function (id) {
      return req("POST", "/tickets/" + encodeURIComponent(id) + "/delete/").then(function (res) {
        if (res.ok) pull({ tickets: true });
        return res;
      });
    },

    /* --- questions --- */
    newQuestion: function (v) {
      return req("POST", "/questions/", { course: v.qcourse, title: v.qtitle, text: v.qbody }).then(function (res) {
        if (res.ok) pull({ questions: true });
        return res;
      });
    },
    questionDelete: function (id) {
      return req("POST", "/questions/" + encodeURIComponent(id) + "/delete/").then(function (res) {
        if (res.ok) pull({ questions: true });
        return res;
      });
    },

    /* --- contact / teach request (public, no token) --- */
    contact: function (v) {
      return req("POST", "/contact/", { name: v.name, email: v.email, kind: v.kind, subject: v.subject, message: v.message }, false);
    },

    /* --- admin: user management (staff only; page: the secret admin file) ---
       App.api.ADMIN_PAGE is the obfuscated filename of the admin page —
       change it in one place if the file is ever renamed. */
    ADMIN_PAGE: "53c24053ec9e29b4a8441a8ce048daf34215d6bbfe12aac00641a74058da380c65ddca1ccf66e5d6b264b350187b923e0136d830989402364b6ab8ed9c616295.html",
    adminStats: function () { return req("GET", "/admin/stats/"); },
    adminUsers: function () { return req("GET", "/admin/users/"); },
    adminUser: function (id) { return req("GET", "/admin/users/" + encodeURIComponent(id) + "/"); },
    adminPatchUser: function (id, patch) {
      return req("PATCH", "/admin/users/" + encodeURIComponent(id) + "/", patch);
    },
    adminDeleteUser: function (id) {
      return req("DELETE", "/admin/users/" + encodeURIComponent(id) + "/");
    },
    adminMessages: function () { return req("GET", "/admin/messages/"); },
    adminSetMessage: function (id, done) {
      return req("PATCH", "/admin/messages/" + encodeURIComponent(id) + "/", { done: !!done });
    },
    adminDeleteMessage: function (id) {
      return req("DELETE", "/admin/messages/" + encodeURIComponent(id) + "/");
    },
    adminComments: function () { return req("GET", "/admin/comments/"); },
    adminSetComment: function (id, approved) {
      return req("PATCH", "/admin/comments/" + encodeURIComponent(id) + "/", { approved: !!approved });
    },
    adminDeleteComment: function (id) {
      return req("DELETE", "/admin/comments/" + encodeURIComponent(id) + "/");
    },

    /* --- dedicated admin auth: HttpOnly cookie session for the secret page.
       The token never touches JS storage; the server sets the cookie. --- */
    adminLogin: function (id, password) {
      return req("POST", "/admin-auth/login/", { id: id, password: password }, false);
    },
    /* me: cookie OR bearer staff — send the bearer too when present */
    adminMe: function () { return req("GET", "/admin-auth/me/"); },
    adminLogout: function () { return req("POST", "/admin-auth/logout/", {}, false); },

    /* ---- admin: orders (list / detail / mark-paid / cancel) ---- */
    adminOrders: function () { return req("GET", "/admin/orders/"); },
    adminOrder: function (code) {
      return req("GET", "/admin/orders/" + encodeURIComponent(code) + "/");
    },
    adminPatchOrder: function (code, patch) {
      return req("PATCH", "/admin/orders/" + encodeURIComponent(code) + "/", patch);
    },

    /* ---- payments (sandbox gateway adapter) ---- */
    checkoutOnline: function () { return req("POST", "/orders/", { pay: "online" }); },
    payments: function () { return req("GET", "/payments/"); },
    payInit: function (orderCode) {
      return req("POST", "/payments/", { order: orderCode });
    },
    payStatus: function (code) {
      return req("GET", "/payments/" + encodeURIComponent(code) + "/");
    },
    payCallback: function (code, authority) {
      return req("POST", "/payments/" + encodeURIComponent(code) + "/callback/", { authority: authority });
    },
    payCancel: function (code) {
      return req("POST", "/payments/" + encodeURIComponent(code) + "/cancel/", {});
    },
    /* resume a pending payment attempt (order payment or wallet recharge) */
    payResume: function (code) {
      return req("POST", "/payments/", { payment: code });
    },
    /* refresh mirrored caches on demand (e.g. after a gateway return) */
    refresh: function (what) { return pull(what); },

    /* ---- admin: tickets / coupons / courses / activity log ---- */
    adminTickets: function () { return req("GET", "/admin/tickets/"); },
    adminTicket: function (code) {
      return req("GET", "/admin/tickets/" + encodeURIComponent(code) + "/");
    },
    adminReplyTicket: function (code, text) {
      return req("POST", "/admin/tickets/" + encodeURIComponent(code) + "/reply/", { text: text });
    },
    adminTicketStatus: function (code, action) {
      return req("POST", "/admin/tickets/" + encodeURIComponent(code) + "/" + action + "/", {});
    },
    adminCoupons: function () { return req("GET", "/admin/coupons/"); },
    adminAddCoupon: function (code, percent) {
      return req("POST", "/admin/coupons/", { code: code, percent: percent });
    },
    adminPatchCoupon: function (code, patch) {
      return req("PATCH", "/admin/coupons/" + encodeURIComponent(code) + "/", patch);
    },
    adminDeleteCoupon: function (code) {
      return req("DELETE", "/admin/coupons/" + encodeURIComponent(code) + "/");
    },
    adminCourses: function () { return req("GET", "/admin/courses/"); },
    adminApiStatus: function () { return req("GET", "/admin/api-status/"); },
    adminSettings: function () { return req("GET", "/admin/settings/"); },
    adminSettingsSave: function (patch) { return req("POST", "/admin/settings/", patch); },
    adminUpload: function (file) {
      /* multipart image upload (logo / course covers) — FormData, so the
         Content-Type header must stay unset (browser sets the boundary) */
      var fd = new FormData();
      fd.append("file", file);
      var headers = { "X-Sabz-Admin": "1" };
      if (token) headers["Authorization"] = "Token " + token;
      return fetch(BASE + "/admin/upload/", { method: "POST", headers: headers, body: fd })
        .then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (data) {
            return { ok: !!(data && data.ok), status: r.status, data: data || {} };
          });
        })
        .catch(function () { return { ok: false, status: 0, data: {}, network: true }; });
    },
    adminPatchCourse: function (id, patch) {
      return req("PATCH", "/admin/courses/" + encodeURIComponent(id) + "/", patch);
    },
    adminAddCourse: function (payload) {
      return req("POST", "/admin/courses/", payload);
    },
    adminDeleteCourse: function (id) {
      return req("DELETE", "/admin/courses/" + encodeURIComponent(id) + "/");
    },
    adminLog: function () { return req("GET", "/admin/log/"); },

  };
  App.api = api;

  /* ---------------- optimistic server syncs ---------------- */
  /* the cart mutations already update the local cache synchronously —
     mirror them to the server quietly */
  App.on("cart:change", function (d) {
    if (!online || !token || !d) return;
    if (d.action === "add" && d.item) {
      req("POST", "/cart/", { course_id: d.item.id }).then(function (res) {
        if (!res.ok && res.data && res.data.error) {
          App.cart.remove(d.item.id);       /* server rejected (e.g. already owned) */
          App.toast(res.data.error, "error");
        }
      });
    } else if (d.action === "remove" && d.id) {
      req("DELETE", "/cart/", { course_id: d.id });
    } else if (d.action === "clear") {
      req("POST", "/cart/clear/");
    } else if (d.action === "coupon") {
      var c = App.cart.coupon();
      if (c && c.code) api.coupon(c.code); else api.coupon(null);
    }
  });

  /* ---------------- boot ---------------- */
  /* boot settles exactly once: pages can wait for it (whenReady) instead
     of guessing — a click that arrives before the ping finishes must not
     take the offline path on a server-backed site */
  var bootDoneResolve = null;
  var bootDone = new Promise(function (res) { bootDoneResolve = res; });
  function boot() {
    req("GET", "/ping/", undefined, false, 15000).then(function (res) {
      if (res.ok) {
        markOnline();
        if (token) pull();                 /* session + all user data */
      }
      bootDoneResolve(true);               /* always settle, online or not */
    });
  }
  function whenReady(cb) {
    if (typeof cb !== "function") return;
    bootDone.then(function () { cb(); });
  }
  boot();

  /* ---------------- site settings (name/logo/theme/banners/hero) ----------------
     The panel saves these; every page paints them on boot.  CSS vars apply
     immediately, DOM parts wait for DOMContentLoaded because api.js loads
     before layout.js builds the header. */
  var LS_SETTINGS = "sabz_site_settings";
  function cachedSettings() {
    try { return JSON.parse(localStorage.getItem(LS_SETTINGS) || "null"); } catch (e) { return null; }
  }
  function applySiteSettings(s) {
    if (!s) return;
    var hex = function (v) { return /^#[0-9a-fA-F]{6}$/.test(v || ""); };
    try {
      var de = document.documentElement;
      if (hex(s.accent)) de.style.setProperty("--green", s.accent);
      if (hex(s.accentDark)) de.style.setProperty("--green-dark", s.accentDark);
      if (hex(s.accentSoft)) de.style.setProperty("--green-soft", s.accentSoft);
    } catch (e) { /* cosmetic */ }
    var dom = function () {
      try {
        if (s.logo) {
          var b = document.querySelector(".brand img");
          if (b) b.setAttribute("src", s.logo);
          var fav = document.querySelector('link[rel="icon"]');
          if (fav) fav.setAttribute("href", s.logo);
        }
        var line = document.querySelector(".hero-title .h-line");
        if (line && s.heroTitle) {
          var spans = line.querySelectorAll("span");
          for (var i = spans.length - 1; i >= 0; i--) {
            if (!spans[i].classList.contains("hero-tag")) { spans[i].textContent = s.heroTitle; break; }
          }
        }
        var hd = document.querySelector(".hero-desc");
        if (hd && s.heroDesc) hd.textContent = s.heroDesc;
        var hbtn = document.querySelector("#hero-search button");
        if (hbtn && s.heroBtn) hbtn.textContent = s.heroBtn;
        var wraps = document.querySelectorAll(".banners");
        for (var w = 0; w < wraps.length; w++) {
          if (s.bannerOn === false) wraps[w].style.display = "none";
        }
        var bans = document.querySelectorAll(".banners .banner");
        if (bans[0]) {
          var b1 = bans[0].querySelector(".banner-text b"), s1 = bans[0].querySelector(".banner-text span");
          if (b1 && s.bannerTgTitle) b1.textContent = s.bannerTgTitle;
          if (s1 && s.bannerTgSub) s1.textContent = s.bannerTgSub;
          if (s.social && s.social.telegram) bans[0].href = s.social.telegram;
        }
        if (bans[1]) {
          var b2 = bans[1].querySelector(".banner-text b"), s2 = bans[1].querySelector(".banner-text span");
          if (b2 && s.bannerIgTitle) b2.textContent = s.bannerIgTitle;
          if (s2 && s.bannerIgSub) s2.textContent = s.bannerIgSub;
          if (s.social && s.social.instagram) bans[1].href = s.social.instagram;
        }
        var fp = document.querySelector(".footer-sec .f-col p");
        if (fp && s.footerText) fp.textContent = s.footerText;
        var crows = document.querySelectorAll(".footer-sec .f-crow a");
        if (crows.length) {
          if (crows[0] && s.social && s.social.telegram) { crows[0].href = s.social.telegram; crows[0].textContent = s.social.telegram.replace(/^https?:\/\/(t\.me\/)?/, "@"); }
          if (crows[1] && s.contactEmail) { crows[1].href = "mailto:" + s.contactEmail; crows[1].textContent = s.contactEmail; }
        }
        var soc = document.querySelectorAll(".footer-sec .f-socials a");
        if (s.social) {
          if (soc[0] && s.social.telegram) soc[0].href = s.social.telegram;
          if (soc[1] && s.social.instagram) soc[1].href = s.social.instagram;
        }
      } catch (e) { /* cosmetic */ }
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", dom);
    else dom();
  }
  function loadSettings() {
    var paint = cachedSettings();
    if (paint) applySiteSettings(paint);
    req("GET", "/site-settings/", undefined, false, 12000).then(function (res) {
      if (res.ok && res.data && res.data.settings) {
        try { localStorage.setItem(LS_SETTINGS, JSON.stringify(res.data.settings)); } catch (e) { /* ignore */ }
        applySiteSettings(res.data.settings);
        App.emit("settings:change", res.data.settings);
      }
    });
  }
  loadSettings();

  /* keep several tabs in sync with the server too */
  window.addEventListener("storage", function (e) {
    if (e.key === LS_TOKEN && online) {
      try { token = localStorage.getItem(LS_TOKEN) || ""; } catch (err) { /* ignore */ }
      pull();
    }
  });
})();
