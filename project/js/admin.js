/* =====================================================
   SabzLearn — Site management (secret admin page)
   Hash routes: #stats  #users  #messages
   -----------------------------------------------------
   Online (Django up + staff session):
     everything is live through /api/admin/* — users,
     roles, bans, wallet adjustments, passwords, deletes
     and the contact/teach message inbox.
   Backend down:
     a clearly-labeled demo mode with persistent local
     data so every capability stays usable offline.
     If the host answers but has no Django (404 on /api),
     the gate falls back to the LOCAL admin login — the
     simple credentials at the top of this file — and opens
     the demo panel for a 60-minute local session.
   Signed-in non-staff visitors get an access-denied view.
   ===================================================== */
(function () {
  "use strict";

  var $ = App.$, $$ = App.$$;
  var esc = App.esc, fa = App.faNum, money = App.money, enNum = App.enNum;
  var user = App.auth.user();

  /* ---------- auth gate ----------
     The panel renders only after an admin session exists: the HttpOnly
     cookie session from the dedicated login form (adminLogin), or a
     bearer staff token. Anything else → the login gate on this page. */

  var main = $("#db-main");

  /* ---------- dates (Jalali) ---------- */
  var fmtLong, fmtShort, fmtTime;
  try {
    fmtLong = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    fmtShort = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { year: "numeric", month: "2-digit", day: "2-digit" });
    fmtTime = new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit" });
  } catch (e) { /* very old browser */ }
  function dLong(ts) {
    try {
      var p = {};
      fmtLong.formatToParts(new Date(ts)).forEach(function (x) { p[x.type] = x.value; });
      return p.weekday + " " + p.day + " " + p.month + " " + p.year;
    } catch (e) { return new Date(ts).toLocaleDateString("fa-IR"); }
  }
  function dShort(ts) { try { return fmtShort.format(new Date(ts || 0)); } catch (e) { return "—"; } }
  function dFull(ts) {
    if (!ts) return "—";
    try { return dShort(ts) + " — " + fmtTime.format(new Date(ts)); } catch (e) { return dShort(ts); }
  }

  function svg(name) { return '<svg class="ic" aria-hidden="true"><use href="#' + name + '"/></svg>'; }
  function avatar(u, size) {
    var c = App.AVATAR_COLORS[(u.avatarColor || 0) % App.AVATAR_COLORS.length];
    var s = "background:" + c + ";";
    if (size) s += "width:" + size + "px;height:" + size + "px;font-size:" + Math.round(size * 0.42) + "px;";
    return '<span class="db-avatar" style="' + s + '">' + esc((u.name || "؟").trim().charAt(0)) + "</span>";
  }
  function contactOf(u) { return u.phone ? fa(u.phone) : (u.email || "—"); }
  function roleBadge(u) {
    return u.isStaff ? '<span class="db-badge is-admin">مدیر</span>' : '<span class="db-badge">کاربر</span>';
  }
  function statusBadge(u) {
    return u.isActive ? '<span class="db-badge is-ok">فعال</span>' : '<span class="db-badge is-ban">مسدود</span>';
  }

  /* =====================================================
     state
     ===================================================== */
  var MODE = "loading";            /* loading | online | demo | denied */
  var stats = null;
  var users = [];
  var messages = [];
  var tickets = [], coupons = [], courses = [], logs = [];
  var courseMeta = { teachers: [], cats: [] };
  var orders = [];
  var comments = [];
  var ticketFilter = "all", ticketQ = "";
  var orderFilter = "all", orderQ = "";
  var ui = {
    route: (location.hash || "#stats").replace("#", ""),
    q: "", role: "all", status: "all", sort: "newest", page: 1, per: 8,
    tab: "profile"
  };
  var ROUTES = { stats: 1, users: 1, orders: 1, messages: 1, tickets: 1, coupons: 1, courses: 1, comments: 1, articles: 1, log: 1, api: 1, settings: 1 };
  if (!ROUTES[ui.route]) ui.route = "stats";

  var TITLES = {
    stats: "داشبورد مدیریت", users: "مدیریت کاربران", orders: "مدیریت سفارش‌ها", messages: "پیام‌های پشتیبانی",
    tickets: "تیکت‌های پشتیبانی", coupons: "کدهای تخفیف", courses: "مدیریت دوره‌ها",
    comments: "مدیریت دیدگاه‌ها", articles: "مقالات آموزشی", log: "لاگ فعالیت مدیرها", api: "وضعیت API و پیامک",
    settings: "تنظیمات سایت"
  };
  var NAV = [
    { r: "stats", t: "داشبورد", i: "i-d-home" },
    { r: "users", t: "کاربران", i: "i-user" },
    { r: "orders", t: "سفارش‌ها", i: "i-d-list" },
    { r: "tickets", t: "تیکت‌ها", i: "i-d-chat" },
    { r: "coupons", t: "کد تخفیف", i: "i-d-percent" },
    { r: "courses", t: "دوره‌ها", i: "i-d-bolt" },
    { r: "comments", t: "دیدگاه‌ها", i: "i-d-chat" },
    { r: "messages", t: "پیام‌ها", i: "i-d-mail" },
    { r: "articles", t: "مقالات", i: "i-doc" },
    { r: "log", t: "لاگ فعالیت", i: "i-d-list" },
    { r: "api", t: "وضعیت API", i: "i-d-bolt" },
    { r: "settings", t: "تنظیمات سایت", i: "i-gear" }
  ];

  /* =====================================================
     demo store (backend unreachable) — persistent, labeled
     + local admin login: وقتی سرور مدیریت در دسترس نیست،
     این شناسه/رمز ساده پنل را در حالت نمایشی باز می‌کند.
     برای تغییر، همین دو مقدار را ویرایش کنید.
     ===================================================== */
  var LS_DEMO = "sabz_admin_demo";
  var LS_LOCAL = "sabz_admin_local";      /* expiry timestamp (ms) of the local admin session */
  var LOCAL_ADMIN_USER = "admin";
  var LOCAL_ADMIN_PASS = "sabz1404";
  var LOCAL_TTL_MS = 60 * 60 * 1000;      /* نشست محلی: ۶۰ دقیقه، مثل نشست سرور */
  var demo = null;

  function localSessionActive() {
    try { return (+localStorage.getItem(LS_LOCAL) || 0) > Date.now(); }
    catch (e) { return false; }
  }
  function localSessionStart() {
    try { localStorage.setItem(LS_LOCAL, String(Date.now() + LOCAL_TTL_MS)); }
    catch (e) { /* storage blocked */ }
  }
  function localSessionEnd() {
    try { localStorage.removeItem(LS_LOCAL); }
    catch (e) { /* storage blocked */ }
  }
  function localLoginOk(id, pass) {
    return id === LOCAL_ADMIN_USER && pass === LOCAL_ADMIN_PASS;
  }
  /* is Django actually behind /api? Its own auth failures are exactly the
     JSON statuses 400/401/403/429 (bad creds, staff-only, throttle).
     Anything else non-ok — 404/500/501 HTML from Apache, 502/503 proxy
     errors, empty bodies — means no Django is answering → the local
     admin login may take over. */
  function serverAbsent(r) {
    if (!r || r.ok) return false;
    return !(r.status === 400 || r.status === 401 || r.status === 403 || r.status === 429);
  }

  function seededRand(seed) {
    var s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return function () {
      s = s * 16807 % 2147483647;
      return (s - 1) / 2147483646;
    };
  }
  function demoInit() {
    try { demo = JSON.parse(localStorage.getItem(LS_DEMO) || "null"); } catch (e) { demo = null; }
    if (demo && demo.users && demo.users.length) return;
    var rnd = seededRand(20261120);
    var names = ["سارا محمدی", "علی رضایی", "محمدکریم خسروی", "نگار احمدی", "رضا قاسمی", "مریم صادقی",
                 "امیر تهرانی", "زهرا کاظمی", "حسین مرادی", "فاطمه نوری", "پویا شریفی"];
    var usersOut = [], DAY = 86400000, now = Date.now();
    /* account #1 = the site admin */
    usersOut.push({
      id: 1, name: "مدیر سبزلرن", phone: "09120000000", email: "", provider: "phone",
      avatarColor: 0, bio: "مدیر ارشد سایت", since: now - 400 * DAY,
      isStaff: true, isActive: true, hasPassword: true,
      orders: [], licenses: [], tickets: [], txs: []
    });
    for (var i = 0; i < names.length; i++) {
      var gmail = i % 4 === 3;
      var nOrders = Math.floor(rnd() * 4);
      var orders = [], licenses = [], txs = [], tickets = [];
      var coursePool = (window.SITE_DATA && SITE_DATA.courses) || [];
      for (var o = 0; o < nOrders; o++) {
        var c = coursePool[Math.floor(rnd() * coursePool.length)] || {};
        var paid = !!c.priceNum;
        var at = now - Math.floor(rnd() * 300 + 5) * DAY;
        var code = "SBZ-" + (31000 + Math.floor(rnd() * 89000));
        orders.push({
          code: code, at: at, discount: 0,
          total: paid ? (c.priceNum || 0) : 0,
          items: [{ id: c.id || "py", title: c.title || "دوره آزمایشی", teacher: c.teacher || "—", price: c.price || "", priceNum: c.priceNum || 0, free: !paid }]
        });
        if (paid) licenses.push({ code: "LIC-" + (42000 + Math.floor(rnd() * 50000)), title: c.title || "دوره", status: "active", at: at });
        txs.push({ id: "WL-" + (70000 + Math.floor(rnd() * 9000)), at: at, amount: paid ? (c.priceNum || 0) : 0, kind: "topup", note: "" });
      }
      if (i % 5 === 1) {
        tickets.push({
          code: "TK-" + (12000 + Math.floor(rnd() * 8000)), subject: "ویدیوهای دوره باز نمی‌شود",
          dept: "tech", prio: "high", status: "open", at: now - Math.floor(rnd() * 20) * DAY,
          messages: [{ at: now - 2 * DAY, text: "سلام، ویدیوی جلسه سوم پخش نمی‌شود.", isSupport: false },
                     { at: now - 1 * DAY, text: "سلام، کش مرورگر را پاک کنید و دوباره امتحان کنید.", isSupport: true }]
        });
      }
      var spent = orders.reduce(function (s, x) { return s + (x.total || 0); }, 0);
      usersOut.push({
        id: 2 + i, name: names[i],
        phone: gmail ? "" : "0912" + String(1000000 + Math.floor(rnd() * 8999999)).slice(0, 7),
        email: gmail ? "user" + (i + 1) + "@gmail.com" : "", provider: gmail ? "gmail" : "phone",
        avatarColor: 1 + (i % 5), bio: i % 3 === 0 ? "علاقه‌مند به برنامه‌نویسی" : "",
        since: now - Math.floor(rnd() * 360 + 1) * DAY,
        isStaff: i === 5, isActive: i !== 7, hasPassword: i % 2 === 0,
        orders: orders, licenses: licenses, tickets: tickets, txs: txs,
        spent: spent
      });
    }
    demo = {
      users: usersOut,
      messages: [
        { id: 1, name: "محمدرضا کاظمی", email: "mrk@example.com", kind: "support", subject: "خطا در پرداخت دوره پایتون", message: "سلام، مبلغ از کارتم کم شد اما سفارش ثبت نشد. لطفاً بررسی کنید.", done: false, at: now - 3 * 3600000 },
        { id: 2, name: "شیدا رحیمی", email: "sheida@example.com", kind: "teach", subject: "درخواست تدریس دوره فیگما", message: "سلام، ۶ سال سابقه طراحی رابط کاربری دارم و مایل به همکاری در تدریس هستم. رزومه کامل را می‌توانم ایمیل کنم.", done: false, at: now - 26 * 3600000 },
        { id: 3, name: "کامران داوری", email: "kamran@example.com", kind: "support", subject: "لایسنس دوره جاوااسکریپت", message: "لایسنس دوره‌ام بعد از خرید صادر نشد؛ سفارش SBZ-31402 را بررسی می‌کنید؟", done: true, at: now - 2 * DAY },
        { id: 4, name: "الهام صالحی", email: "elham@example.com", kind: "other", subject: "پیشنهاد دوره React Native", message: "لطفاً یک دوره جامع React Native بگذارید، ممنون از سایت خوبتان.", done: false, at: now - 4 * DAY },
        { id: 5, name: "بهنام عزیزی", email: "behnam@example.com", kind: "teach", subject: "تدریس دوره امنیت وب", message: "مدرس دوره امنیت وب با ۹ سال تجربه پنتستر هستم. نمونه‌کار موجود است.", done: true, at: now - 9 * DAY }
      ]
    };
    demoSave();
  }
  function demoSave() { try { localStorage.setItem(LS_DEMO, JSON.stringify(demo)); } catch (e) { /* storage blocked */ } }
  function demoRow(u) {
    var orders = u.orders || [];
    return {
      id: u.id, name: u.name, phone: u.phone, email: u.email, provider: u.provider,
      avatarColor: u.avatarColor, bio: u.bio || "", since: u.since,
      isStaff: !!u.isStaff, isActive: !!u.isActive, hasPassword: !!u.hasPassword,
      orders: orders.length,
      paidOrders: orders.filter(function (o) { return (o.total || 0) > 0; }).length,
      spent: orders.reduce(function (s, o) { return s + (o.total || 0); }, 0),
      balance: (u.txs || []).reduce(function (s, t) { return s + (t.amount || 0); }, 0),
      openTickets: (u.tickets || []).filter(function (t) { return t.status === "open"; }).length,
      tickets: (u.tickets || []).length,
      licenses: (u.licenses || []).length
    };
  }
  function demoStats() {
    var u = demo.users;
    var DAY = 86400000;
    return {
      users: u.length,
      staff: u.filter(function (x) { return x.isStaff; }).length,
      banned: u.filter(function (x) { return !x.isActive; }).length,
      newUsers: u.filter(function (x) { return x.since >= Date.now() - 30 * DAY; }).length,
      orders: u.reduce(function (s, x) { return s + (x.orders || []).length; }, 0),
      revenue: u.reduce(function (s, x) { return s + (x.orders || []).reduce(function (a, o) { return a + (o.total || 0); }, 0); }, 0),
      monthRevenue: 0,
      openTickets: u.reduce(function (s, x) { return s + (x.tickets || []).filter(function (t) { return t.status === "open"; }).length; }, 0),
      unreadMessages: demo.messages.filter(function (m) { return !m.done; }).length,
      licenses: u.reduce(function (s, x) { return s + (x.licenses || []).length; }, 0),
      courses: ((window.SITE_DATA && SITE_DATA.courses) || []).length,
      comments: 0
    };
  }

  /* =====================================================
     modal primitives (stacked: confirm/wallet open ON TOP
     of the detail modal instead of replacing it)
     ===================================================== */
  var modalRoot = $("#db-modal-root");
  var stack = [];                 /* {ov, form, detail} */
  function cur() { return stack.length ? stack[stack.length - 1] : null; }

  function clearErrors(form) {
    $$(".db-f.is-err", form).forEach(function (f) { f.classList.remove("is-err"); });
    $$(".db-ferr", form).forEach(function (p) { p.textContent = ""; });
  }
  function showErrors(form, errs) {
    var first = null;
    Object.keys(errs || {}).forEach(function (name) {
      var f = form.querySelector('[data-f="' + name + '"]');
      if (!f) return;
      f.classList.add("is-err");
      var p = f.querySelector(".db-ferr");
      if (p) p.textContent = errs[name];
      if (!first) first = f.querySelector("input, select, textarea");
    });
    if (first) first.focus();
  }
  function readForm(form) {
    var v = {};
    $$("[name]", form).forEach(function (el) {
      v[el.name] = typeof el.value === "string" ? el.value.trim() : el.value;
    });
    return v;
  }
  document.addEventListener("input", function (e) {
    var f = e.target.closest && e.target.closest(".db-f.is-err");
    if (f) { f.classList.remove("is-err"); var p = f.querySelector(".db-ferr"); if (p) p.textContent = ""; }
  });

  function openModal(o) {
    var below = cur();
    if (below) below.ov.style.display = "none";

    var ov = document.createElement("div");
    ov.className = "db-ov" + (o.wide ? " is-wide" : "");
    ov.innerHTML =
      '<form class="db-modal" role="dialog" aria-modal="true" aria-labelledby="db-m-t" novalidate>' +
        '<div class="dm-head"><h2 id="db-m-t">' + o.title + '</h2><button type="button" class="dm-x" data-close aria-label="بستن">' + svg("i-x") + "</button></div>" +
        '<div class="dm-body">' + o.body + "</div>" +
        '<div class="dm-foot">' +
          (o.submit ? '<button type="submit" class="db-btn ' + (o.danger ? "is-danger" : "is-primary") + '">' + o.submit + "</button>" : "") +
          (o.cancel !== null ? '<button type="button" class="db-btn is-ghost" data-close>' + (o.cancel || "انصراف") + "</button>" : "") +
        "</div>" +
      "</form>";
    modalRoot.appendChild(ov);
    App.lockScroll(true);
    var item = { ov: ov, form: ov.firstChild, o: o, prevFocus: below ? below.prevFocus : document.activeElement };
    if (below) item.prevFocus = below.prevFocus;   /* the page element under the whole stack */
    stack.push(item);
    var form = item.form;

    ov.addEventListener("mousedown", function (e) { if (e.target === ov) closeModal(); });
    form.addEventListener("click", function (e) {
      if (e.target.closest("[data-close]")) { closeModal(); return; }
      var el = e.target.closest("[data-act]");
      if (el && o.onAct) o.onAct(el.getAttribute("data-act"), el.getAttribute("data-id"), el, form);
    });
    form.addEventListener("keydown", function (e) {
      if (e.key !== "Tab") return;
      var items = $$("input, select, textarea, button:not([disabled])", form).filter(function (x) { return x.offsetParent !== null; });
      if (!items.length) return;
      var first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!o.onSubmit) { closeModal(); return; }
      clearErrors(form);
      var res = o.onSubmit(readForm(form), form);
      if (res === true) closeModal();
      else if (res && typeof res === "object") showErrors(form, res);
    });
    if (o.onOpen) o.onOpen(form);
    var f = form.querySelector("input:not([type=hidden]), select, textarea") ||
            form.querySelector("button[type=submit]") || form.querySelector(".dm-x");
    if (f) f.focus();
    return item;
  }
  function closeModal() {
    var item = stack.pop();
    if (!item) return;
    item.ov.remove();
    var below = cur();
    if (below) {
      below.ov.style.display = "";
      var f = below.form.querySelector("input:not([type=hidden]), select, textarea") ||
              below.form.querySelector("button[type=submit]") || below.form.querySelector(".dm-x");
      if (f) f.focus();
    } else {
      App.lockScroll(false);
      if (item.prevFocus && item.prevFocus.focus && document.contains(item.prevFocus)) item.prevFocus.focus();
    }
  }
  function confirmBox(title, text, submit, onYes) {
    openModal({
      title: title, submit: submit, cancel: "انصراف", danger: true,
      body: '<p class="lead">' + text + "</p>",
      onSubmit: function () { onYes(); return true; }
    });
  }

  /* =====================================================
     data access — online through the API, demo locally
     ===================================================== */
  var api = App.api || {};

  function loadAll() {
    return Promise.all([api.adminUsers(), api.adminMessages(),
                        api.adminTickets(), api.adminCoupons(),
                        api.adminCourses(), api.adminLog(),
                        api.adminOrders && api.adminOrders(),
                        api.adminComments && api.adminComments()])
      .then(function (r) {
        if (r[0].ok) users = (r[0].data.users || []);
        if (r[1].ok) messages = (r[1].data.messages || []);
        if (r[2] && r[2].ok) tickets = (r[2].data.tickets || []);
        if (r[3] && r[3].ok) coupons = (r[3].data.coupons || []);
        if (r[4] && r[4].ok) {
          courses = (r[4].data.courses || []);
          courseMeta.teachers = (r[4].data.teachers || []);
          courseMeta.cats = (r[4].data.cats || []);
        }
        if (r[5] && r[5].ok) logs = (r[5].data.log || []);
        if (r[6] && r[6].ok) orders = (r[6].data.orders || []);
        if (r[7] && r[7].ok) comments = (r[7].data.comments || []);
      });
  }
  function fetchDetail(id) {
    if (MODE === "online") return api.adminUser(id).then(function (res) {
      if (res.ok) return res.data;
      throw new Error(res.data && res.data.error || "خطا");
    });
    var u = demo.users.filter(function (x) { return x.id === id; })[0];
    if (!u) throw new Error("کاربر پیدا نشد.");
    return Promise.resolve({ user: demoRow(u), orders: u.orders, tickets: u.tickets, licenses: u.licenses, txs: u.txs });
  }
  function patchUser(id, patch) {
    if (MODE === "online") return api.adminPatchUser(id, patch);
    var u = demo.users.filter(function (x) { return x.id === id; })[0];
    if (!u) return Promise.resolve({ ok: false, data: { error: "کاربر پیدا نشد." } });
    var errors = null;
    if ("name" in patch && String(patch.name).trim().length < 3) errors = { name: "نام و نام خانوادگی را کامل وارد کنید." };
    if (!errors && "email" in patch && patch.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(patch.email)) errors = { email: "آدرس ایمیل معتبر نیست." };
    if (errors) return Promise.resolve({ ok: false, data: { errors: errors } });
    if ("name" in patch) u.name = String(patch.name).trim().slice(0, 60);
    if ("email" in patch) u.email = String(patch.email).trim().toLowerCase();
    if ("bio" in patch) u.bio = String(patch.bio).trim().slice(0, 80);
    if ("avatarColor" in patch) u.avatarColor = Math.max(0, +patch.avatarColor || 0);
    if ("isStaff" in patch) u.isStaff = !!patch.isStaff;
    if ("isActive" in patch) u.isActive = !!patch.isActive;
    if ("password" in patch && patch.password) { u.hasPassword = true; }
    if ("walletDelta" in patch && +patch.walletDelta) {
      var bal = (u.txs || []).reduce(function (s, t) { return s + (t.amount || 0); }, 0);
      if (bal + (+patch.walletDelta) < 0) return Promise.resolve({ ok: false, data: { errors: { walletDelta: "کسر بیشتر از موجودی کیف پول امکان‌پذیر نیست." } } });
      (u.txs || (u.txs = [])).unshift({ id: "ADJ-" + (1000 + Math.floor(Math.random() * 8999)), at: Date.now(), amount: +patch.walletDelta, kind: "adjust", note: String(patch.walletNote || "") });
    }
    demoSave();
    return Promise.resolve({ ok: true, data: { user: demoRow(u) } });
  }
  function deleteUser(id) {
    if (MODE === "online") return api.adminDeleteUser(id);
    var u = demo.users.filter(function (x) { return x.id === id; })[0];
    demo.users = demo.users.filter(function (x) { return x.id !== id; });
    demoSave();
    return Promise.resolve({ ok: true, data: { deleted: u && u.name } });
  }
  function setMessage(id, done) {
    if (MODE === "online") return api.adminSetMessage(id, done);
    var m = demo.messages.filter(function (x) { return x.id === id; })[0];
    if (m) { m.done = !!done; demoSave(); }
    return Promise.resolve({ ok: true });
  }
  function deleteMessage(id) {
    if (MODE === "online") return api.adminDeleteMessage(id);
    demo.messages = demo.messages.filter(function (x) { return x.id !== id; });
    demoSave();
    return Promise.resolve({ ok: true });
  }

  /* =====================================================
     boot
     ===================================================== */
  function boot() {
    api.adminMe().then(function (me) {
      if (!me.ok) {
        /* no Django on this host + a live local session → demo panel */
        if (serverAbsent(me) && localSessionActive()) { enterDemo(); return; }
        localSessionEnd();
        renderGate();
        return;
      }
      if (me.data && me.data.name) {
        user = { name: me.data.name, phone: "", email: "", isStaff: true, avatarColor: 0 };
      }
      api.adminStats().then(function (res) {
        if (res.ok) {
          MODE = "online";
          stats = res.data.stats;
          return loadAll().then(finishBoot);
        }
        if (res.status === 403) { renderGate(); return; }
        enterDemo();
      });
    }).catch(function () {
      enterDemo();
    });
  }
  /* demo panel on the persistent localStorage store (no server) */
  function enterDemo() {
    MODE = "demo";
    /* a local session has no site-account identity → give the panel one
       so the sidebar avatar and name render */
    if (!user) user = { name: "مدیر سایت", phone: "", email: "", isStaff: true, avatarColor: 0 };
    demoInit();
    stats = demoStats();
    users = demo.users.map(demoRow);
    messages = demo.messages.slice();
    finishBoot();
  }
  function finishBoot() {
    renderSide();
    setModeChip();
    render();
  }

  /* ---------- login gate (rendered instead of the panel) ---------- */
  function renderGate(res) {
    MODE = "gate";
    document.title = "ورود مدیر — مدیریت سبزلرن";
    var shell = document.querySelector(".db-shell");
    if (shell) shell.classList.add("is-gate");
    var err = (res && res.data && (res.data.error || res.data.message)) || "";
    main.innerHTML =
      '<section class="admin-gate">' +
        '<form class="admin-gate-card" id="admin-gate-form" novalidate>' +
          '<span class="gate-ic" aria-hidden="true">' + svg("i-shield") + "</span>" +
          "<h1>ورود مدیر</h1>" +
          '<p class="lead">برای دسترسی به پنل مدیریت، شناسه و رمز مدیر را وارد کنید.</p>' +
          '<label class="gate-label" for="gate-id">شناسه مدیر</label>' +
          '<input class="db-in" id="gate-id" name="id" type="text" autocomplete="off" spellcheck="false" required>' +
          '<label class="gate-label" for="gate-pass">رمز عبور</label>' +
          '<div class="db-pw">' +
            '<input class="db-in" id="gate-pass" name="password" type="password" autocomplete="new-password" required>' +
            '<button type="button" id="gate-eye" aria-label="نمایش رمز" aria-pressed="false">' + svg("i-eye") + "</button>" +
          "</div>" +
          '<p class="gate-err" id="gate-err" role="alert" aria-live="assertive"' + (err ? ' data-show="1">' + esc(err) : ">") + "</p>" +
          '<button type="submit" class="db-btn is-primary gate-submit">ورود به پنل مدیریت</button>' +
          '<p class="gate-note">نشست شما ۶۰ دقیقه اعتبار دارد و در کوکی امن (HttpOnly) نگهداری می‌شود؛ تلاش‌های ناموفق محدود و در لاگ ثبت می‌شوند.</p>' +
        "</form>" +
      "</section>";
    if (err) $("#gate-err").classList.add("is-show");
    $("#gate-eye").addEventListener("click", function () {
      var inp = $("#gate-pass");
      var show = inp.type === "password";
      inp.type = show ? "text" : "password";
      this.setAttribute("aria-pressed", show ? "true" : "false");
      this.setAttribute("aria-label", show ? "پنهان کردن رمز" : "نمایش رمز");
    });
    $("#admin-gate-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var btn = this.querySelector(".gate-submit");
      var errEl = $("#gate-err");
      var id = $("#gate-id").value.trim(), pw = $("#gate-pass").value;
      errEl.classList.remove("is-show");
      btn.disabled = true;
      btn.textContent = "در حال بررسی…";
      api.adminLogin(id, pw).then(function (r) {
        if (r.ok) { location.reload(); return; }
        /* سرور پاسخ می‌دهد ولی جنگو پشت /api نیست → ورود محلی */
        if (serverAbsent(r)) {
          if (localLoginOk(id, pw)) { localSessionStart(); location.reload(); return; }
          btn.disabled = false;
          btn.textContent = "ورود به پنل مدیریت";
          errEl.textContent = "شناسه یا رمز مدیر اشتباه است (سرور مدیریت در دسترس نیست؛ ورود محلی فعال است).";
          errEl.classList.add("is-show");
          return;
        }
        btn.disabled = false;
        btn.textContent = "ورود به پنل مدیریت";
        errEl.textContent = (r.data && (r.data.error || r.data.message)) || "ورود ناموفق بود.";
        errEl.classList.add("is-show");
      }).catch(function () {
        /* قطع ارتباط واقعی (مثل باز کردن فایل به‌صورت لوکال) → همان ورود محلی */
        if (localLoginOk(id, pw)) { localSessionStart(); location.reload(); return; }
        btn.disabled = false;
        btn.textContent = "ورود به پنل مدیریت";
        errEl.textContent = "اتصال به سرور ممکن نیست و شناسه/رمز محلی هم اشتباه است.";
        errEl.classList.add("is-show");
      });
    });
    setTimeout(function () { $("#gate-id").focus(); }, 0);
  }

  function setModeChip() {
    var chip = $("#db-mode");
    if (MODE === "online") { chip.textContent = "متصل به سرور"; chip.className = "db-mode is-online"; }
    else if (MODE === "demo") { chip.textContent = "حالت نمایشی (بدون سرور)"; chip.className = "db-mode is-demo"; }
    else if (MODE === "denied") { chip.textContent = "دسترسی محدود"; chip.className = "db-mode is-denied"; }
    else chip.textContent = "…";
  }

  /* =====================================================
     sidebar
     ===================================================== */
  function renderSide() {
    $("#db-user").innerHTML =
      avatar(user) +
      '<div class="db-user-info"><b>' + esc(user.name) + "</b><span>" + esc(user.phone ? fa(user.phone) : (user.email || "")) + "</span></div>" +
      '<div class="db-user-acts">' +
        '<a href="account.html" class="db-ibtn" aria-label="پنل کاربری من" title="پنل کاربری من">' + svg("i-d-home") + "</a>" +
        '<button type="button" class="db-ibtn" id="db-logout" aria-label="خروج از حساب" title="خروج">' + svg("i-out") + "</button>" +
      "</div>";
    $("#db-logout").addEventListener("click", function () {
      if (MODE === "demo") { localSessionEnd(); App.auth.logout(); renderGate(); return; }
      /* end the admin cookie session, then the normal session */
      api.adminLogout().then(function () { App.auth.logout(); });
    });
    $("#db-nav").innerHTML = NAV.map(function (n) {
      return '<a href="#' + n.r + '" data-r="' + n.r + '">' + svg(n.i) + "<span>" + n.t + "</span>" +
        (n.r === "messages" && unreadCount() ? '<em class="db-soon-tag" style="background:#fdeeee;color:#c24141">' + fa(unreadCount()) + "</em>" : "") +
        "</a>";
    }).join("");
    $("#db-nav-links").innerHTML =
      '<a href="courses.html" target="_blank" rel="noopener">' + svg("i-d-bolt") + "<span>فروشگاه دوره‌ها</span></a>" +
      '<a href="account.html">' + svg("i-gear") + "<span>پنل کاربری من</span></a>";
  }
  function unreadCount() { return messages.filter(function (m) { return !m.done; }).length; }

  /* =====================================================
     views
     ===================================================== */
  /* ---------- tickets ---------- */
  function viewTickets() {
    if (MODE !== "online") return demoOnlyCard("تیکت‌ها");
    var q = ticketQ.trim().toLowerCase();
    var list = tickets.filter(function (t) {
      if (ticketFilter !== "all" && t.status !== ticketFilter) return false;
      if (!q) return true;
      return (t.subject || "").toLowerCase().indexOf(q) > -1 ||
             (t.user && t.user.name || "").indexOf(q) > -1 ||
             String(t.code).indexOf(q) > -1;
    });
    return '<section class="db-card"><h2 class="db-h">تیکت‌های پشتیبانی <span class="db-count">(' + fa(list.length) + ")</span></h2>" +
      '<div class="adm-toolbar">' +
        '<div class="adm-search">' + svg("i-search") + '<input id="adm-tq" type="search" placeholder="جستجو در موضوع، کاربر و کد…" value="' + esc(ticketQ) + '" maxlength="60"></div>' +
        '<select class="adm-select" id="adm-tstatus" aria-label="فیلتر وضعیت تیکت">' +
          '<option value="all"' + (ticketFilter === "all" ? " selected" : "") + '>همه</option>' +
          '<option value="open"' + (ticketFilter === "open" ? " selected" : "") + '>باز</option>' +
          '<option value="closed"' + (ticketFilter === "closed" ? " selected" : "") + ">بسته</option></select>" +
      "</div>" +
      '<div class="db-tw"><table class="db-table"><thead><tr><th>کد</th><th>موضوع</th><th>کاربر</th><th>پیام‌ها</th><th>وضعیت</th></tr></thead><tbody>' +
      (list.map(function (t) {
        return '<tr class="is-click" data-act="open-ticket" data-id="' + esc(t.code) + '">' +
          '<td data-label="کد" dir="ltr">' + esc(t.code) + "</td>" +
          '<td data-label="موضوع">' + esc(t.subject) + "</td>" +
          '<td data-label="کاربر">' + esc(t.user ? t.user.name : "—") + "</td>" +
          '<td data-label="پیام‌ها">' + fa(t.messages || 0) + "</td>" +
          '<td data-label="وضعیت">' + (t.status === "open" ? '<span class="db-badge is-wait">باز</span>' : '<span class="db-badge is-off">بسته</span>') + "</td></tr>";
      }).join("") || '<tr><td colspan="5" style="text-align:center;padding:26px">تیکتی پیدا نشد.</td></tr>') +
      "</tbody></table></div></section>";
  }

  /* ---------- orders ---------- */
  var ORDER_STATUS = {
    paid: ["is-ok", "پرداخت‌شده"],
    pending: ["is-wait", "در انتظار پرداخت"],
    canceled: ["is-off", "لغو شده"]
  };
  function viewOrders() {
    if (MODE !== "online") return demoOnlyCard("مدیریت سفارش‌ها");
    var q = (orderQ || "").trim().toLowerCase();
    var list = orders.filter(function (o) {
      if (orderFilter !== "all" && o.status !== orderFilter) return false;
      if (!q) return true;
      return String(o.code).indexOf(q) > -1 || (o.user && o.user.name || "").indexOf(q) > -1;
    });
    return '<section class="db-card"><h2 class="db-h">سفارش‌ها <span class="db-count">(' + fa(list.length) + ")</span></h2>" +
      '<div class="adm-toolbar">' +
        '<div class="adm-search">' + svg("i-search") + '<input id="adm-oq" type="search" placeholder="جستجو در کد سفارش و نام کاربر…" value="' + esc(orderQ) + '" maxlength="60"></div>' +
        '<select class="adm-select" id="adm-ostatus" aria-label="فیلتر وضعیت سفارش">' +
          '<option value="all"' + (orderFilter === "all" ? " selected" : "") + '>همه</option>' +
          '<option value="pending"' + (orderFilter === "pending" ? " selected" : "") + '>در انتظار پرداخت</option>' +
          '<option value="paid"' + (orderFilter === "paid" ? " selected" : "") + '>پرداخت‌شده</option>' +
          '<option value="canceled"' + (orderFilter === "canceled" ? " selected" : "") + ">لغو شده</option></select>" +
      "</div>" +
      '<div class="db-tw"><table class="db-table"><thead><tr><th>کد سفارش</th><th>کاربر</th><th>دوره‌ها</th><th>مبلغ</th><th>تاریخ</th><th>وضعیت</th></tr></thead><tbody>' +
      (list.map(function (o) {
        var st = ORDER_STATUS[o.status] || ORDER_STATUS.paid;
        return '<tr class="is-click" data-act="open-order" data-id="' + esc(o.code) + '">' +
          '<td data-label="کد سفارش" dir="ltr">' + esc(o.code) + "</td>" +
          '<td data-label="کاربر">' + esc(o.user ? o.user.name : "—") + "</td>" +
          '<td data-label="دوره‌ها" class="desc">' + esc(o.titles || "") + (o.items > 3 ? " …" : "") + "</td>" +
          '<td data-label="مبلغ" class="amt">' + (o.total ? money(o.total) + "<small>تومان</small>" : "رایگان") + "</td>" +
          '<td data-label="تاریخ">' + dShort(o.at) + "</td>" +
          '<td data-label="وضعیت"><span class="db-badge ' + st[0] + '">' + st[1] + "</span></td></tr>";
      }).join("") || '<tr><td colspan="6" style="text-align:center;padding:26px">سفارشی پیدا نشد.</td></tr>') +
      "</tbody></table></div></section>";
  }
  function openOrder(code) {
    openModal({
      title: "سفارش " + code, wide: true, cancel: null, body: '<p class="lead">در حال دریافت…</p>',
      onAct: function (act, ocode) {
        if (act === "order-paid") {
          api.adminPatchOrder(ocode, { action: "mark-paid" }).then(function (res) {
            if (res.ok) {
              App.toast("سفارش پرداخت شد و لایسنس‌ها صادر شدند.", "success");
              while (stack.length) closeModal();
              loadAll().then(function () { render(true); });
            } else App.toast((res.data && res.data.error) || "خطا", "error");
          });
        }
        if (act === "order-cancel") {
          confirmBox("لغو سفارش", "سفارش <b dir=\"ltr\">" + esc(ocode) + "</b> و پرداخت بازِ آن لغو می‌شود. مطمئنید؟", "بله، لغو شود", function () {
            api.adminPatchOrder(ocode, { action: "cancel" }).then(function (res) {
              if (res.ok) {
                App.toast("سفارش لغو شد.", "success");
                while (stack.length) closeModal();
                loadAll().then(function () { render(true); });
              } else App.toast((res.data && res.data.error) || "خطا", "error");
            });
          });
        }
      }
    });
    api.adminOrder(code).then(function (res) {
      var m = cur();
      if (!m) return;
      if (!res.ok) {
        m.form.querySelector(".dm-body").innerHTML = '<p class="lead">' + esc((res.data && res.data.error) || "خطا") + "</p>";
        return;
      }
      var o = res.data.order;
      var st = ORDER_STATUS[o.status] || ORDER_STATUS.paid;
      var rows = (o.items || []).map(function (it) {
        return '<div class="db-ord-i"><div class="t"><b>' + esc(it.title) + "</b><span>" + esc(it.teacher || "") + "</span></div>" +
          '<div class="p">' + (it.priceNum ? money(it.priceNum) + "<small>تومان</small>" : "رایگان") + "</div></div>";
      }).join("");
      var pays = (o.payments || []).map(function (p) {
        var s = ORDER_STATUS[p.status] || ["", p.status];
        return '<div class="db-ord-i"><div class="t"><b dir="ltr">' + esc(p.code) + "</b><span>" + esc(p.method) + " — " + s[1] +
          (p.ref ? " — کد پیگیری " + esc(p.ref) : "") + "</span></div>" +
          '<div class="p">' + money(p.amount) + "<small>تومان</small></div></div>";
      }).join("");
      var pend = o.status === "pending";
      m.form.querySelector(".dm-body").innerHTML =
        '<div class="db-kv">' +
          '<div><span>کد سفارش</span><b dir="ltr">' + esc(o.code) + "</b></div>" +
          '<div><span>کاربر</span><b>' + esc(o.user ? o.user.name : "—") + "</b></div>" +
          '<div><span>تاریخ</span><b>' + dFull(o.at) + "</b></div>" +
          '<div><span>وضعیت</span><b><span class="db-badge ' + st[0] + '">' + st[1] + "</span></b></div>" +
        "</div>" +
        '<div class="db-ord-list">' + (rows || "—") + "</div>" +
        (pays ? '<h3 style="font-size:.95rem;margin:14px 0 6px">تلاش‌های پرداخت</h3><div class="db-ord-list">' + pays + "</div>" : "") +
        '<div class="db-ord-sum"><div><span>پرداخت نهایی</span><b>' + money(o.total) + "<small>تومان</small></b></div>" +
          (o.discount ? '<div><span>تخفیف</span><b class="is-ok">' + money(o.discount) + "<small>تومان</small></b></div>" : "") + "</div>" +
        (pend ? '<p class="lead" style="font-size:.8rem">سفارش در انتظار پرداخت است؛ با «تایید پرداخت نقدی» لایسنس‌ها صادر می‌شوند یا آن را لغو کنید.</p>' : "");
      var foot = m.form.querySelector(".dm-foot");
      if (foot && pend) {
        foot.innerHTML =
          '<button type="button" class="db-btn is-primary" data-act="order-paid" data-id="' + esc(o.code) + '">تایید پرداخت نقدی</button>' +
          '<button type="button" class="db-btn is-danger" data-act="order-cancel" data-id="' + esc(o.code) + '">لغو سفارش</button>' +
          '<button type="button" class="db-btn is-ghost" data-close>بستن</button>';
      }
    });
  }

  /* ---------- coupons ---------- */
  function viewCoupons() {
    if (MODE !== "online") return demoOnlyCard("کدهای تخفیف");
    return '<section class="db-card"><h2 class="db-h">کدهای تخفیف <span class="db-count">(' + fa(coupons.length) + ")</span></h2>" +
      '<form id="adm-coupon-form" class="adm-toolbar" style="flex-wrap:wrap">' +
        '<input class="adm-select" id="cp-code" placeholder="کد جدید (مثلاً NOWRUZ)" maxlength="20" style="min-width:180px;direction:ltr" aria-label="کد تخفیف">' +
        '<input class="adm-select" id="cp-percent" type="number" min="1" max="90" placeholder="درصد" style="min-width:110px" aria-label="درصد تخفیف">' +
        '<button type="submit" class="db-btn is-primary">افزودن</button>' +
      "</form>" +
      '<div class="db-tw"><table class="db-table"><thead><tr><th>کد</th><th>درصد</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>' +
      (coupons.map(function (c) {
        return '<tr data-code="' + esc(c.code) + '">' +
          '<td data-label="کد" dir="ltr"><b>' + esc(c.code) + "</b></td>" +
          '<td data-label="درصد">' + fa(c.percent) + "٪</td>" +
          '<td data-label="وضعیت">' + (c.active ? '<span class="db-badge is-ok">فعال</span>' : '<span class="db-badge is-off">غیرفعال</span>') + "</td>" +
          '<td data-label="عملیات"><div class="db-acts" style="margin:0">' +
            '<button type="button" class="db-btn is-ghost" data-act="coupon-toggle" data-id="' + esc(c.code) + '">' + (c.active ? "غیرفعال" : "فعال") + "</button>" +
            '<button type="button" class="db-btn is-ghost" data-act="coupon-del" data-id="' + esc(c.code) + '">حذف</button>' +
          "</div></td></tr>";
      }).join("") || '<tr><td colspan="4" style="text-align:center;padding:26px">هنوز کد تخفیفی ثبت نشده است.</td></tr>') +
      "</tbody></table></div></section>";
  }

  /* ---------- courses ---------- */
  var COURSE_LEVELS = ["مقدماتی", "متوسط", "مقدماتی تا پیشرفته", "همه سطوح", "پیشرفته"];
  function courseOptions(list, val, slugKey) {
    return list.map(function (x) {
      var sl = slugKey ? x[slugKey] : x;
      return '<option value="' + esc(sl) + '"' + (sl === val ? " selected" : "") + ">" + esc(slugKey ? x.name : x) + "</option>";
    }).join("");
  }
  function viewCourses() {
    if (MODE !== "online") return demoOnlyCard("مدیریت دوره‌ها");
    return '<section class="db-card"><h2 class="db-h">مدیریت دوره‌ها <span class="db-count">(' + fa(courses.length) + ")</span></h2>" +
      '<p class="lead" style="margin:0 0 12px">نام، قیمت، تخفیف، وضعیت و همه‌ی مشخصات دوره‌ها را از همین‌جا مدیریت کنید؛ تغییرات بلافاصله روی سایت و APIها اعمال می‌شود و در لاگ ثبت می‌گردد.</p>' +
      '<div style="margin:0 0 14px"><button type="button" class="db-btn is-primary" data-act="course-add"><span>افزودن دوره جدید</span></button></div>' +
      '<div class="db-tw"><table class="db-table"><thead><tr><th>دوره</th><th>مدرس</th><th>قیمت</th><th>تخفیف (۰-۹۰)</th><th>وضعیت</th><th>اقدام</th></tr></thead><tbody>' +
      (courses.map(function (c) {
        return '<tr data-id="' + esc(c.id) + '">' +
          '<td data-label="دوره">' + esc(c.title) + "</td>" +
          '<td data-label="مدرس">' + esc(c.teacher) + "</td>" +
          '<td data-label="قیمت" class="amt">' + (c.free ? "رایگان" : money(c.priceNum)) + "</td>" +
          '<td data-label="تخفیف"><input class="adm-select" style="min-width:90px" type="number" min="0" max="90" value="' + (parseInt((c.off || "0").replace(/[^۰-۹0-9]/g, "").replace(/[۰-۹]/g, function (d) { return "۰۱۲۳۴۵۶۷۸۹".indexOf(d); })) || 0) + '" data-off-input aria-label="درصد تخفیف ' + esc(c.title) + '">"' +
          (c.saleUntil ? '<div style="font-size:10.5px;margin-top:4px;color:var(--db-muted)">پایان: ' + dShort(c.saleUntil) + "</div>" : "") + "</td>" +
          '<td data-label="وضعیت"><select class="adm-select" data-status-select aria-label="وضعیت دوره">' +
            '<option value=""' + (c.status === "" ? " selected" : "") + ">فعال</option>" +
            '<option value="soon"' + (c.status === "soon" ? " selected" : "") + ">به‌زودی</option></select></td>" +
          '<td data-label="اقدام"><div class="db-acts">' +
            '<button type="button" class="db-btn is-ghost" data-act="course-save" data-id="' + esc(c.id) + '">ذخیره</button>' +
            '<button type="button" class="db-btn is-ghost is-sm" data-act="course-edit" data-id="' + esc(c.id) + '">ویرایش</button>' +
            '<button type="button" class="db-btn is-ghost is-sm is-danger" data-act="course-del" data-id="' + esc(c.id) + '">حذف</button>' +
          "</div></td></tr>";
      }).join("") || '<tr><td colspan="6" style="text-align:center;padding:26px">دوره‌ای نیست.</td></tr>') +
      "</tbody></table></div></section>";
  }

  /* add / edit course (full fields) */
  /* datetime-local value for a timestamp (local time) */
  function saleUntilLocal(msv) {
    var d = new Date(msv);
    var p = function (n) { return (n < 10 ? "0" : "") + n; };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "T" + p(d.getHours()) + ":" + p(d.getMinutes());
  }
  function openCourseEditor(cid) {
    if (MODE !== "online") return;
    var c = cid ? courses.filter(function (x) { return x.id === cid; })[0] : null;
    var statusSel =
      '<option value=""' + (!c || c.status === "" ? " selected" : "") + ">فعال</option>" +
      '<option value="soon"' + (c && c.status === "soon" ? " selected" : "") + ">به‌زودی</option>";
    var yn = function (v) {
      return '<option value="1"' + (v ? " selected" : "") + ">بله</option>" +
             '<option value="0"' + (v ? "" : " selected") + ">خیر</option>";
    };
    openModal({
      title: c ? "ویرایش دوره — " + esc(c.title) : "افزودن دوره جدید",
      wide: true,
      submit: c ? "ذخیره تغییرات" : "افزودن دوره",
      body:
        (!c ? '<div class="db-f" data-f="id"><label>شناسه دوره (لاتین کوچک، رقم و خط‌تیره — یکتا)</label><input class="db-in" name="id" dir="ltr" placeholder="مثلا python-1404" maxlength="40"><p class="db-ferr" role="alert"></p></div>' : "") +
        '<div class="db-f" data-f="title"><label>عنوان دوره</label><input class="db-in" name="title" value="' + esc(c ? c.title : "") + '" maxlength="200"><p class="db-ferr" role="alert"></p></div>' +
        '<div class="db-f" data-f="teacher"><label>مدرس</label><select class="adm-select" name="teacher">' + courseOptions(courseMeta.teachers, c ? c.teacherSlug : "", "slug") + '</select><p class="db-ferr" role="alert"></p></div>' +
        '<div class="db-f" data-f="cat"><label>دسته</label><select class="adm-select" name="cat">' + courseOptions(courseMeta.cats, c ? c.catSlug : "", "slug") + '</select><p class="db-ferr" role="alert"></p></div>' +
        '<div class="db-f" data-f="level"><label>سطح دوره</label><select class="adm-select" name="level">' + courseOptions(COURSE_LEVELS, c ? (c.level || "مقدماتی") : "مقدماتی") + '</select><p class="db-ferr" role="alert"></p></div>' +
        '<div class="db-f" data-f="topic"><label>موضوع (برچسب)</label><input class="db-in" name="topic" value="' + esc(c ? c.topic : "") + '" maxlength="60" dir="ltr" placeholder="مثلا Python"><p class="db-ferr" role="alert"></p></div>' +
        '<div class="db-f" data-f="priceNum"><label>قیمت (تومان — صفر = نمایش «رایگان» اگر گزینه‌ی رایگان فعال باشد)</label><input class="db-in" name="priceNum" type="number" min="0" step="1000" dir="ltr" value="' + (c ? c.priceNum : 0) + '"><p class="db-ferr" role="alert"></p></div>' +
        '<div class="db-f" data-f="oldPriceNum"><label>قیمت قبل از تخفیف (۰ = خالی)</label><input class="db-in" name="oldPriceNum" type="number" min="0" step="1000" dir="ltr" value="' + (c ? c.oldPriceNum : 0) + '"><p class="db-ferr" role="alert"></p></div>' +
        '<div class="db-f" data-f="studentsNum"><label>تعداد دانشجو</label><input class="db-in" name="studentsNum" type="number" min="0" dir="ltr" value="' + (c ? c.studentsNum : 0) + '"><p class="db-ferr" role="alert"></p></div>' +
        '<div class="db-f" data-f="hours"><label>ساعت (عدد فارسی یا لاتین)</label><input class="db-in" name="hours" value="' + esc(c ? c.hours : "") + '" maxlength="8" dir="ltr"><p class="db-ferr" role="alert"></p></div>' +
        '<div class="db-f" data-f="chapters"><label>تعداد فصل</label><input class="db-in" name="chapters" value="' + esc(c ? c.chapters : "") + '" maxlength="8" dir="ltr"><p class="db-ferr" role="alert"></p></div>' +
        '<div class="db-f" data-f="videos"><label>تعداد ویدیو</label><input class="db-in" name="videos" value="' + esc(c ? c.videos : "") + '" maxlength="8" dir="ltr"><p class="db-ferr" role="alert"></p></div>' +
        '<div class="db-f" data-f="cover"><label>کاور دوره — نام فایل از assets/img یا آپلود تصویر جدید</label>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">' +
            '<input class="db-in" name="cover" id="cov-in" dir="ltr" value="' + esc(c ? c.cover : "") + '" maxlength="80" style="flex:1;min-width:170px">' +
            '<button type="button" class="db-btn" id="cov-btn">آپلود کاور</button>' +
            '<input type="file" id="cov-file" accept="image/*" style="display:none">' +
          "</div><p class=\"db-ferr\" role=\"alert\"></p></div>" +
        '<div class="db-f" data-f="saleUntil"><label>پایان تخفیف (تخفیف زمان‌دار — پس از این تاریخ، قیمت عادی نمایش داده می‌شود؛ خالی = بدون محدودیت)</label><input class="db-in" name="saleUntil" type="datetime-local" dir="ltr" value="' + (c && c.saleUntil ? saleUntilLocal(c.saleUntil) : "") + '"><p class="db-ferr" role="alert"></p></div>' +
        '<div class="db-f" data-f="status"><label>وضعیت انتشار</label><select class="adm-select" name="status">' + statusSel + '</select><p class="db-ferr" role="alert"></p></div>' +
        '<div class="db-f" data-f="free"><label>رایگان؟</label><select class="adm-select" name="free">' + yn(c ? c.free : false) + '</select><p class="db-ferr" role="alert"></p></div>' +
        '<div class="db-f" data-f="isNew"><label>نمایش در «جدیدترین‌ها»؟</label><select class="adm-select" name="isNew">' + yn(c ? c.isNew : false) + '</select><p class="db-ferr" role="alert"></p></div>' +
        '<div class="db-f" data-f="short"><label>خلاصه کوتاه</label><input class="db-in" name="short" value="' + esc(c ? c.short : "") + '" maxlength="120"><p class="db-ferr" role="alert"></p></div>' +
        '<div class="db-f" data-f="desc"><label>توضیح کوتاه (صفحه‌ی دوره)</label><textarea class="db-in" name="desc" rows="2" maxlength="500">' + esc(c ? c.desc : "") + '</textarea><p class="db-ferr" role="alert"></p></div>' +
        '<div class="db-f" data-f="longDesc"><label>توضیح کامل</label><textarea class="db-in" name="longDesc" rows="4" maxlength="5000">' + esc(c ? c.longDesc : "") + '</textarea><p class="db-ferr" role="alert"></p></div>',
      onSubmit: function (v, form) {
        function err(name, msg) {
          var f = form.querySelector('[data-f="' + name + '"]');
          if (f) { f.classList.add("is-err"); var p = f.querySelector(".db-ferr"); if (p) p.textContent = msg; }
          else App.toast(msg, "error");
        }
        var payload = {
          title: v.title, teacher: v.teacher, cat: v.cat, level: v.level,
          topic: v.topic, cover: v.cover, hours: v.hours, chapters: v.chapters,
          videos: v.videos, short: v.short, desc: v.desc, longDesc: v.longDesc,
          free: v.free === "1", isNew: v.isNew === "1",
        };
        if (!c) { payload.id = (v.id || "").trim(); payload.status = ""; }
        else payload.status = v.status;
        ["priceNum", "oldPriceNum", "studentsNum"].forEach(function (k) { payload[k] = Math.max(0, parseInt(v[k], 10) || 0); });
        payload.saleUntil = v.saleUntil ? (new Date(v.saleUntil).getTime() || 0) : 0;
        var call = c ? api.adminPatchCourse(c.id, payload) : api.adminAddCourse(payload);
        call.then(function (res) {
          if (res.ok) {
            App.toast(c ? "تغییرات دوره ذخیره شد." : "دوره ساخته شد و در سایت منتشر شد.", "success");
            closeModal();
            loadAll().then(function () { render(true); });
          } else {
            var er = (res.data && res.data.errors) || {};
            var shown = false;
            Object.keys(er).forEach(function (k) { err(k, er[k]); shown = true; });
            if (!shown) err("title", (res.data && res.data.error) || "ذخیره نشد.");
          }
        });
        return false;
      },
    });
    /* cover upload — modal content is inserted synchronously, so direct
       bindings right after openModal() are safe */
    var covBtn = document.getElementById("cov-btn");
    var covFile = document.getElementById("cov-file");
    if (covBtn && covFile) {
      covBtn.addEventListener("click", function () { covFile.click(); });
      covFile.addEventListener("change", function () {
        var f = covFile.files && covFile.files[0];
        if (!f) return;
        App.toast("در حال آپلود کاور…", "info");
        api.adminUpload(f).then(function (res) {
          if (res.ok) {
            var ci = document.getElementById("cov-in");
            if (ci) ci.value = res.data.url;
            App.toast("کاور آپلود شد؛ «ذخیره تغییرات» را بزنید تا اعمال شود.", "success");
          } else App.toast((res.data && (res.data.errors && res.data.errors.file || res.data.error)) || "آپلود کاور ناموفق بود.", "error");
        });
      });
    }
  }

  /* ---------- comments moderation ---------- */
  function viewComments() {
    if (MODE !== "online") return demoOnlyCard("مدیریت دیدگاه‌ها");
    return '<section class="db-card"><h2 class="db-h">دیدگاه‌های دوره‌ها <span class="db-count">(' + fa(comments.length) + ")</span></h2>" +
      '<div class="db-tw"><table class="db-table"><thead><tr><th>دوره</th><th>نویسنده</th><th>متن</th><th>وضعیت</th><th>اقدام</th></tr></thead><tbody>' +
      (comments.map(function (c) {
        return "<tr>" +
          '<td data-label="دوره"><a class="db-link" href="course.html?id=' + esc(c.course) + '">' + esc(c.courseTitle) + "</a></td>" +
          '<td data-label="نویسنده">' + esc(c.name) + (c.isSeed ? ' <span class="db-badge is-wait">نمونه</span>' : "") + "</td>" +
          '<td data-label="متن">' + esc(String(c.text).slice(0, 90)) + (String(c.text).length > 90 ? "…" : "") + "</td>" +
          '<td data-label="وضعیت"><span class="db-badge ' + (c.approved ? "is-ok" : "is-bad") + '">' + (c.approved ? "نمایش" : "پنهان") + "</span></td>" +
          '<td data-label="اقدام"><div class="db-acts">' +
            '<button type="button" class="db-btn ' + (c.approved ? "is-ghost" : "is-primary") + ' is-sm" data-act="comment-toggle" data-id="' + c.id + '">' + (c.approved ? "پنهان" : "نمایش") + "</button>" +
            '<button type="button" class="db-btn is-ghost is-sm is-danger" data-act="comment-del" data-id="' + c.id + '">حذف</button>' +
          "</div></td></tr>";
      }).join("") || '<tr><td colspan="5" class="db-empty">دیدگاهی ثبت نشده است.</td></tr>') +
      "</tbody></table></div></section>";
  }

  /* ---------- articles (static catalog — read-only) ---------- */
  function viewArticles() {
    var arts = (window.SITE_DATA && window.SITE_DATA.articles) || [];
    return '<section class="db-card"><h2 class="db-h">مقالات آموزشی <span class="db-count">(' + fa(arts.length) + ')</span></h2>' +
      '<p class="lead">مقالات بخش محتوای ثابت سایت هستند (مدیریت متن در data.js)؛ از اینجا می‌توانید فهرست را ببینید و مستقیم باز کنید.</p>' +
      '<div class="db-tw"><table class="db-table"><thead><tr><th>عنوان</th><th>دسته</th><th>زمان مطالعه</th><th>اقدام</th></tr></thead><tbody>' +
      (arts.map(function (a) {
        return "<tr>" +
          '<td data-label="عنوان">' + esc(a.title) + "</td>" +
          '<td data-label="دسته">' + esc(a.cat || "—") + "</td>" +
          '<td data-label="زمان مطالعه">' + (a.read ? fa(String(a.read)) : "—") + " دقیقه</td>" +
          '<td data-label="اقدام"><a class="db-btn is-ghost is-sm" href="article.html?id=' + esc(a.id) + '">مشاهده</a></td></tr>';
      }).join("") || '<tr><td colspan="4" class="db-empty">مقاله‌ای یافت نشد.</td></tr>') +
      "</tbody></table></div></section>";
  }

  /* ---------- activity log ---------- */
  function viewLog() {
    if (MODE !== "online") return demoOnlyCard("لاگ فعالیت");
    return '<section class="db-card"><h2 class="db-h">لاگ فعالیت مدیرها <span class="db-count">(' + fa(logs.length) + ")</span></h2>" +
      '<div class="db-tw"><table class="db-table"><thead><tr><th>زمان</th><th>مدیر</th><th>اقدام</th><th>هدف</th><th>جزئیات</th></tr></thead><tbody>' +
      (logs.map(function (l) {
        var names = { "user-ban": "مسدودسازی کاربر", "user-unban": "رفع مسدودی", "user-role": "تغییر نقش",
                      "coupon-create": "ساخت کد تخفیف", "coupon-toggle": "تغییر وضعیت کد", "coupon-percent": "تغییر درصد کد",
                      "coupon-delete": "حذف کد تخفیف", "course-update": "ویرایش دوره",
                      "course-create": "افزودن دوره", "course-delete": "حذف دوره",
                      "comment-moderate": "مدیریت دیدگاه", "comment-delete": "حذف دیدگاه",
                      "admin-login": "ورود مدیر", "admin-login-failed": "تلاش ناموفق ورود مدیر", "admin-logout": "خروج مدیر",
                      "ticket-reply": "پاسخ تیکت", "ticket-close": "بستن تیکت", "ticket-reopen": "بازکردن تیکت",
                      "payment-paid": "تایید پرداخت", "order-paid": "تایید پرداخت نقدی سفارش", "order-cancel": "لغو سفارش" };
        return '<tr>' +
          '<td data-label="زمان">' + dShort(l.at) + "</td>" +
          '<td data-label="مدیر">' + esc(l.admin) + "</td>" +
          '<td data-label="اقدام">' + (names[l.action] || esc(l.action)) + "</td>" +
          '<td data-label="هدف" dir="ltr">' + esc(l.target) + "</td>" +
          '<td data-label="جزئیات">' + esc(l.detail || "—") + "</td></tr>";
      }).join("") || '<tr><td colspan="5" style="text-align:center;padding:26px">هنوز اقدامی ثبت نشده است.</td></tr>') +
      "</tbody></table></div></section>";
  }

  function demoOnlyCard(title) {
    return '<section class="db-card" style="background:#fff7e8"><b>' + title + ' — نیازمند سرور</b>' +
      '<p class="lead" style="margin-top:6px">این بخش مستقیماً با دیتابیس کار دارد و در حالت نمایشی (بدون بک‌اند) در دسترس نیست. جنگو را اجرا کنید و با حساب مدیر وارد شوید.</p></section>';
  }

  /* ---------- وضعیت API و پیامک ---------- */
  var apiStatus = null;          /* /admin/api-status/ payload */
  var apiProbes = [];            /* browser-side probes: [{name, ms, ok, info}] */
  var apiProbing = false;

  function probeEndpoint(name, fn) {
    var t0 = Date.now();
    return fn().then(function (res) {
      apiProbes.push({ name: name, ms: Date.now() - t0, ok: !!res.ok,
                       info: res.ok ? "" : ((res.status === 0 ? "قطع شبکه/تایم‌اوت" : "خطای سرور " + res.status)) });
    }).catch(function () {
      apiProbes.push({ name: name, ms: Date.now() - t0, ok: false, info: "خطای شبکه" });
    });
  }
  function probeApi() {
    if (apiProbing) return;
    apiProbing = true;
    apiProbes = [];
    apiStatus = null;
    render(true);
    probeEndpoint("ping (GET /api/ping/)", function () { return api.ping(); })
      .then(function () { return probeEndpoint("catalog (GET /api/catalog/)", function () { return api.catalog(); }); })
      .then(function () {
        return probeEndpoint("api-status (GET /api/admin/api-status/)", function () {
          return api.adminApiStatus().then(function (res) {
            if (res.ok) apiStatus = res.data;
            return res;
          });
        });
      })
      .then(function () {
        apiProbing = false;
        render(true);
      });
  }
  function saveOtpMode() {
    var mode = _stv("otp-mode");
    var payload = { otpMode: mode, gatewayProvider: _stv("otp-gw-provider"), gatewayKey: _stv("otp-gw-key") };
    if (mode === "gateway" && !payload.gatewayKey) {
      App.toast("برای حالت درگاه پیامک، کلید API درگاه را وارد کنید.", "error");
      return;
    }
    var btn = $('[data-act="otp-save"]');
    if (btn) btn.disabled = true;
    api.adminSettingsSave(payload).then(function (res) {
      if (btn) btn.disabled = false;
      if (res.ok) {
        siteSettings = res.data.settings;
        App.toast("حالت پیامک ذخیره شد؛ در صورت خطای درگاه، خودکار به سندباکس برمی‌گردد.", "success");
        probeApi();
      } else App.toast((res.data && res.data.error) || "ذخیره نشد.", "error");
    });
  }
  function viewApi() {
    if (MODE !== "online") return demoOnlyCard("وضعیت API و پیامک");
    var s = apiStatus;
    var badge = function (okk, okTxt, badTxt) {
      return '<span class="db-badge ' + (okk ? "is-ok" : "is-bad") + '">' + (okk ? okTxt : badTxt) + "</span>";
    };
    /* OTP / پیامک */
    var otpHtml = '<section class="db-card"><h2 class="db-h">پیامک و کد تایید (OTP)</h2>' +
      (s ? '<div class="db-kv" style="grid-template-columns:1fr 1fr">' +
        "<div>حالت ارسال کد<b>" + (s.demoOtp ? badge(true, "سندباکس (کد روی صفحه)", "") : "نمایشی — درگاه واقعی") + "</b></div>" +
        "<div>اعتبار کد<b>" + fa(s.otpTtl) + " ثانیه</b></div>" +
        "<div>حداکثر تلاش<b>" + fa(s.otpMaxTries) + " بار</b></div>" +
        "<div>کدهای ۲۴ ساعت اخیر<b>" + fa(s.counts.otps24h) + "</b></div>" +
        '<div>پایگاه‌داده<b>' + badge(s.dbOk, "سالم", "خطا") + (s.dbOk ? " (" + fa(s.dbLatencyMs) + "ms)" : "") + "</b></div>" +
        '<div>کش سرور<b>' + badge(s.cacheOk, "سالم", "خطا") + "</b></div>" +
        "</div>" +
        '<div class="db-kv" style="grid-template-columns:1fr 1fr;margin-top:14px">' +
          '<div><label style="display:block;margin-bottom:6px">حالت ارسال کد تایید</label><select class="adm-select" id="otp-mode">' +
            '<option value="sandbox"' + (s.otpMode !== "gateway" ? " selected" : "") + ">سندباکس — کد روی صفحه نمایش داده می‌شود</option>" +
            '<option value="gateway"' + (s.otpMode === "gateway" ? " selected" : "") + ">درگاه پیامک واقعی</option>" +
          "</select></div>" +
          '<div><label style="display:block;margin-bottom:6px">درگاه</label><select class="adm-select" id="otp-gw-provider">' +
            '<option value=""' + (!(siteSettings && siteSettings.gatewayProvider) ? " selected" : "") + ">— انتخاب کنید —</option>" +
            '<option value="kavenegar"' + (siteSettings && siteSettings.gatewayProvider === "kavenegar" ? " selected" : "") + ">کاوه‌نگار</option>" +
          "</select></div>" +
          "<div style=\"grid-column:1/-1\">" + (_stvSafe("otp-gw-key", siteSettings && siteSettings.gatewayKey) || "") + "</div>" +
        "</div>" +
        '<div style="margin-top:10px"><button type="button" class="db-btn is-primary" data-act="otp-save"><span>ذخیره حالت پیامک</span></button></div>' +
        '<p class="lead" style="margin:10px 0 0">در حالت درگاه، کد برای شماره موبایل واقعاً پیامک می‌شود؛ اگر درگاه خطا بدهد یا کلید نباشد، سیستم <b>خودکار به سندباکس برمی‌گردد</b> و کد روی صفحه‌ی کاربر نمایش داده می‌شود تا هیچ‌کس گیر نکند. ایمیل همیشه در سندباکس نمایش داده می‌شود (درگاه ایمیل تنظیم نشده).</p>'
        : '<p class="lead">در حال دریافت وضعیت از سرور…</p>') + "</section>";
    /* سلامت endpointها از سمت مرورگر */
    var probeRows = apiProbes.map(function (p) {
      return "<tr><td>" + esc(p.name) + '</td><td class="amt">' + (p.ok ? fa(p.ms) + "ms" : "—") + '</td><td>' +
        badge(p.ok, "پاسخ سالم", p.info || "خطا") + "</td></tr>";
    }).join("") || '<tr><td colspan="3" style="text-align:center;padding:20px">بررسی نشده — دکمه‌ی «بررسی دوباره» را بزنید.</td></tr>';
    var probesHtml = '<section class="db-card"><h2 class="db-h">سلامت API از سمت مرورگر</h2>' +
      '<div class="db-tw"><table class="db-table"><thead><tr><th>اندپوینت</th><th>زمان پاسخ</th><th>وضعیت</th></tr></thead><tbody>' +
      probeRows + "</tbody></table></div>" +
      '<div style="margin-top:12px"><button type="button" class="db-btn is-primary" data-act="api-reprobe"><span>' +
      (apiProbing ? "در حال بررسی…" : "بررسی دوباره") + "</span></button></div></section>";
    /* شمارش‌ها */
    var countsHtml = s ? '<section class="db-card"><h2 class="db-h">شمارش داده‌ها</h2><div class="db-kv" style="grid-template-columns:1fr 1fr">' +
      "<div>کاربران<b>" + fa(s.counts.users) + "</b></div>" +
      "<div>مدیرها<b>" + fa(s.counts.staff) + "</b></div>" +
      "<div>دوره‌ها<b>" + fa(s.counts.courses) + "</b></div>" +
      "<div>سفارش‌ها<b>" + fa(s.counts.orders) + "</b></div>" +
      "<div>توکن‌های فعال<b>" + fa(s.counts.tokens) + "</b></div>" +
      "<div>نسخه‌ی API<b>" + esc(s.version) + (s.debug ? " (DEBUG)" : "") + "</b></div>" +
      "</div></section>" : "";
    return otpHtml + probesHtml + countsHtml;
  }

  /* ---------- تنظیمات سایت ---------- */
  var siteSettings = null;
  var settingsLoading = false;
  function loadSiteSettings() {
    if (MODE !== "online" || settingsLoading) return;
    settingsLoading = true;
    api.adminSettings().then(function (res) {
      settingsLoading = false;
      if (res.ok && res.data && res.data.settings) siteSettings = res.data.settings;
      render(true);
    });
  }
  var _stv = function (id) { var el = $("#" + id); return el ? el.value.trim() : ""; };
  function _stvSafe(id, val) {
    return '<input class="db-in" id="' + id + '" dir="ltr" placeholder="' +
      (val ? "کلید ذخیره‌شده: " + esc(String(val).slice(0, 4)) + "… — برای تغییر بنویسید" : "کلید API درگاه") + '">';
  }
  function saveSiteSettings() {
    var payload = {
      siteName: _stv("st-name"), tagline: _stv("st-tagline"), logo: _stv("st-logo"),
      accent: _stv("st-accent"), accentDark: _stv("st-accent-dark"), accentSoft: _stv("st-accent-soft"),
      heroTitle: _stv("st-hero-title"), heroDesc: _stv("st-hero-desc"), heroBtn: _stv("st-hero-btn"),
      bannerOn: _stv("st-banner-on") === "1",
      bannerTgTitle: _stv("st-tg-title"), bannerTgSub: _stv("st-tg-sub"),
      bannerIgTitle: _stv("st-ig-title"), bannerIgSub: _stv("st-ig-sub"),
      footerText: _stv("st-footer"),
      social: { telegram: _stv("st-soc-tg"), instagram: _stv("st-soc-ig"), youtube: _stv("st-soc-yt") },
      contactPhone: _stv("st-phone"), contactEmail: _stv("st-email"),
    };
    var btn = $('[data-act="st-save"]');
    if (btn) btn.disabled = true;
    api.adminSettingsSave(payload).then(function (res) {
      if (btn) btn.disabled = false;
      if (res.ok) {
        siteSettings = res.data.settings;
        try { localStorage.setItem("sabz_site_settings", JSON.stringify(res.data.settings)); } catch (err) { /* ignore */ }
        App.toast("تنظیمات ذخیره شد و برای همه‌ی بازدیدکننده‌ها اعمال گردید.", "success");
        render(true);
      } else {
        App.toast((res.data && res.data.error) || "ذخیره تنظیمات ناموفق بود.", "error");
      }
    });
  }
  function uploadSiteImage(file, targetInput, previewId) {
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) { App.toast("حجم فایل باید کمتر از ۳ مگابایت باشد.", "error"); return; }
    App.toast("در حال آپلود تصویر…", "info");
    api.adminUpload(file).then(function (res) {
      if (res.ok) {
        var inp = $("#" + targetInput);
        if (inp) inp.value = res.data.url;
        var pv = $("#" + previewId);
        if (pv) pv.src = res.data.url;
        App.toast("تصویر آپلود شد؛ برای اعمال نهایی، «ذخیره تنظیمات» را بزنید.", "success");
      } else {
        App.toast((res.data && (res.data.errors && res.data.errors.file || res.data.error)) || "آپلود ناموفق بود.", "error");
      }
    });
  }
  function viewSettings() {
    if (MODE !== "online") return demoOnlyCard("تنظیمات سایت");
    var s = siteSettings;
    if (!s) return '<section class="db-card"><p class="lead">در حال دریافت تنظیمات…</p></section>';
    var f = function (id, label, val, extra) {
      return '<div class="db-f" style="margin-bottom:12px"><label>' + label + "</label>" +
        '<input class="db-in" id="' + id + '" value="' + esc(val || "") + '"' + (extra || "") + "></div>";
    };
    var ta = function (id, label, val) {
      return '<div class="db-f" style="margin-bottom:12px"><label>' + label + "</label>" +
        '<textarea class="db-in" id="' + id + '" rows="2">' + esc(val || "") + "</textarea></div>";
    };
    return '<section class="db-card"><h2 class="db-h">هویت و تم سایت</h2>' +
      '<div class="db-kv" style="grid-template-columns:1fr 1fr">' +
        "<div>" + f("st-name", "نام سایت", s.siteName, ' maxlength="40"') + "</div>" +
        "<div>" + f("st-tagline", "شعار / توضیح کوتاه", s.tagline, ' maxlength="80"') + "</div>" +
      "</div>" +
      '<div class="db-f" style="margin-bottom:12px"><label>آدرس لوگو (آپلود فایل یا مسیر)</label>' +
        '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">' +
          '<img id="st-logo-prev" src="' + esc(s.logo || "assets/img/logo.webp") + '" alt="لوگو" style="height:44px;background:#fff;padding:4px;border-radius:8px" onerror="this.style.opacity=.25">' +
          '<input class="db-in" id="st-logo" dir="ltr" value="' + esc(s.logo || "") + '" style="flex:1;min-width:180px" placeholder="/uploads/u_xxx.webp">' +
          '<button type="button" class="db-btn" data-act="st-upload"><span>آپلود لوگو</span></button>' +
          '<input type="file" id="st-file" accept="image/*" style="display:none">' +
        "</div></div>" +
      '<div class="db-kv" style="grid-template-columns:repeat(3,1fr)">' +
        '<div><label style="display:block;margin-bottom:6px">رنگ اصلی</label><input type="color" class="db-in" id="st-accent" value="' + esc(s.accent || "#1eb35b") + '" style="height:44px;padding:4px"></div>' +
        '<div><label style="display:block;margin-bottom:6px">رنگ هاور</label><input type="color" class="db-in" id="st-accent-dark" value="' + esc(s.accentDark || "#17994e") + '" style="height:44px;padding:4px"></div>' +
        '<div><label style="display:block;margin-bottom:6px">رنگ پس‌زمینه‌ی ملایم</label><input type="color" class="db-in" id="st-accent-soft" value="' + esc(s.accentSoft || "#e8f7ee") + '" style="height:44px;padding:4px"></div>' +
      "</div>" +
      '<p class="lead" style="margin:10px 0 0">رنگ‌ها بلافاصله روی کل سایت (دکمه‌ها، لینک‌ها، منو و…) اعمال می‌شود؛ پیش‌فرض اصلی: <b dir="ltr">#1eb35b</b></p></section>' +
      '<section class="db-card"><h2 class="db-h">صفحه‌ی اصلی (Hero و بنرها)</h2>' +
        f("st-hero-title", "عنوان بزرگ هیرو", s.heroTitle, ' maxlength="120"') +
        ta("st-hero-desc", "توضیح زیر عنوان", s.heroDesc) +
        f("st-hero-btn", "متن دکمه‌ی جست‌وجو/شروع", s.heroBtn, ' maxlength="40"') +
        '<div class="db-f" style="margin-bottom:12px"><label>نمایش بنرهای تخفیف؟</label><select class="adm-select" id="st-banner-on"><option value="1"' + (s.bannerOn ? " selected" : "") + ">نمایش</option><option value=\"0\"" + (!s.bannerOn ? " selected" : "") + ">پنهان</option></select></div>" +
        '<div class="db-kv" style="grid-template-columns:1fr 1fr">' +
          "<div>" + f("st-tg-title", "بنر تلگرام — عنوان", s.bannerTgTitle, ' maxlength="120"') + "</div>" +
          "<div>" + f("st-tg-sub", "بنر تلگرام — زیرعنوان", s.bannerTgSub, ' maxlength="120"') + "</div>" +
          "<div>" + f("st-ig-title", "بنر اینستاگرام — عنوان", s.bannerIgTitle, ' maxlength="120"') + "</div>" +
          "<div>" + f("st-ig-sub", "بنر اینستاگرام — زیرعنوان", s.bannerIgSub, ' maxlength="120"') + "</div>" +
        "</div></section>" +
      '<section class="db-card"><h2 class="db-h">فوتر و ارتباط با ما</h2>' +
        ta("st-footer", "متن «درباره ما» در فوتر", s.footerText) +
        '<div class="db-kv" style="grid-template-columns:1fr 1fr">' +
          "<div>" + f("st-soc-tg", "لینک تلگرام", s.social.telegram, ' dir="ltr" placeholder="https://t.me/..."') + "</div>" +
          "<div>" + f("st-soc-ig", "لینک اینستاگرام", s.social.instagram, ' dir="ltr" placeholder="https://instagram.com/..."') + "</div>" +
          "<div>" + f("st-soc-yt", "لینک یوتیوب", s.social.youtube, ' dir="ltr"') + "</div>" +
          "<div>" + f("st-phone", "تلفن پشتیبانی", s.contactPhone, ' dir="ltr" maxlength="30"') + "</div>" +
          "<div>" + f("st-email", "ایمیل پشتیبانی", s.contactEmail, ' dir="ltr" maxlength="120"') + "</div>" +
        "</div>" +
        '<div style="display:flex;gap:12px;align-items:center;margin-top:8px;flex-wrap:wrap">' +
          '<button type="button" class="db-btn is-primary" data-act="st-save"><span>ذخیره تنظیمات</span></button>' +
          '<span class="lead" style="margin:0">تغییرات بلافاصله برای همه‌ی بازدیدکننده‌ها اعمال می‌شود و در لاگ ثبت می‌گردد.</span>' +
        "</div></section>";
  }

  function openTicket(code) {
    openModal({ title: "تیکت " + code, wide: true, cancel: null, body: '<p class="lead">در حال دریافت…</p>' });
    api.adminTicket(code).then(function (res) {
      var m = cur();
      if (!m) return;
      if (!res.ok) {
        m.form.querySelector(".dm-body").innerHTML = '<p class="lead">' + esc((res.data && res.data.error) || "خطا") + "</p>";
        return;
      }
      var t = res.data.ticket;
      var thread = t.messages.map(function (msg) {
        return '<div style="border:1px solid #e7ece9;border-radius:12px;padding:10px 14px;margin:8px 0;background:' + (msg.isSupport ? "#eef7f2" : "#f8faf9") + '">' +
          '<small style="color:#6b7772">' + (msg.isSupport ? "پشتیبانی" : esc(t.user.name)) + " — " + dShort(msg.at) + "</small>" +
          '<p style="margin:4px 0 0;line-height:1.9">' + esc(msg.text) + "</p></div>";
      }).join("");
      var acts = t.status === "open"
        ? '<button type="button" class="db-btn is-ghost" data-act="ticket-close" data-id="' + esc(t.code) + '">بستن تیکت</button>'
        : '<button type="button" class="db-btn is-ghost" data-act="ticket-reopen" data-id="' + esc(t.code) + '">بازکردن دوباره</button>';
      m.form.querySelector(".dm-body").innerHTML =
        "<p>موضوع: <b>" + esc(t.subject) + "</b> — کاربر: " + esc(t.user.name) + (t.user.email ? " (" + esc(t.user.email) + ")" : "") + "</p>" +
        '<div style="max-height:300px;overflow:auto">' + thread + "</div>" +
        '<div style="margin-top:14px"><label for="adm-reply" style="font-size:.85rem">پاسخ پشتیبانی</label>' +
        '<textarea id="adm-reply" class="adm-select" rows="3" style="width:100%" maxlength="2000" placeholder="پاسخ شما به کاربر…"></textarea>' +
        '<div class="db-acts" style="margin-top:10px"><button type="button" class="db-btn is-primary" data-act="ticket-reply" data-id="' + esc(t.code) + '">ارسال پاسخ</button>' + acts + "</div></div>";
    });
  }

  function viewStats() {
    function card(icon, num, label, href) {
      return '<a href="' + href + '" class="db-stat"><span class="db-stat-ic">' + svg(icon) + "</span><div><b>" + num + '</b><span class="t">' + label + "</span></div></a>";
    }
    var latest = users.slice().sort(function (a, b) { return b.since - a.since; }).slice(0, 5);
    return (
      (MODE === "demo"
        ? '<section class="db-card" style="background:#fff7e8"><b>حالت نمایشی</b><p class="lead" style="margin-top:6px">سرور در دسترس نیست؛ داده‌های این صفحه نمایشی هستند و تغییرات در همین مرورگر ذخیره می‌شود. برای مدیریت واقعی، بک‌اند جنگو را اجرا کنید و با حساب مدیر وارد شوید.</p></section>'
        : "") +
      '<section class="db-card"><h2 class="db-h">نمای کلی</h2><div class="db-stats">' +
        card("i-user", fa(stats.users), "کاربر ثبت‌نام‌شده", "#users") +
        card("i-d-bolt", fa(stats.newUsers), "عضو جدید ۳۰ روز اخیر", "#users") +
        card("i-box", fa(stats.orders), "سفارش ثبت‌شده", "#users") +
        card("i-wallet", money(stats.revenue) + " تومان", "درآمد کل", "#users") +
        card("i-d-mail", fa(stats.openTickets), "تیکت باز", "account.html#tickets") +
        card("i-inbox", fa(stats.unreadMessages), "پیام بررسی‌نشده", "#messages") +
        card("i-shield", fa(stats.licenses), "لایسنس صادرشده", "#users") +
        card("i-doc", fa(stats.courses), "دوره در کاتالوگ", "courses.html") +
      "</div></section>" +
      '<section class="db-card"><h2 class="db-h">آخرین کاربران</h2><div class="db-tw"><table class="db-table">' +
        "<thead><tr><th>کاربر</th><th>تماس</th><th>عضویت</th><th>وضعیت</th></tr></thead><tbody>" +
        (latest.map(function (u) {
          return '<tr class="is-click" data-act="open-user" data-id="' + u.id + '">' +
            '<td data-label="کاربر"><span class="adm-cell-user">' + avatar(u, 30) + " " + esc(u.name) + roleBadge(u) + "</span></td>" +
            '<td data-label="تماس" dir="ltr">' + contactOf(u) + "</td>" +
            '<td data-label="عضویت">' + dShort(u.since) + "</td>" +
            '<td data-label="وضعیت">' + statusBadge(u) + "</td></tr>";
        }).join("") || '<tr><td colspan="4">کاربری ثبت نشده است.</td></tr>') +
      "</tbody></table></div></section>"
    );
  }

  function filteredUsers() {
    var q = enNum(ui.q.trim().toLowerCase());
    var list = users.filter(function (u) {
      if (ui.role === "staff" && !u.isStaff) return false;
      if (ui.role === "user" && u.isStaff) return false;
      if (ui.status === "active" && !u.isActive) return false;
      if (ui.status === "banned" && u.isActive) return false;
      if (!q) return true;
      return (u.name || "").toLowerCase().indexOf(q) > -1 ||
             String(u.phone || "").indexOf(q) > -1 ||
             String(u.email || "").toLowerCase().indexOf(q) > -1;
    });
    list.sort(function (a, b) {
      if (ui.sort === "oldest") return a.since - b.since;
      if (ui.sort === "spent") return b.spent - a.spent;
      if (ui.sort === "orders") return b.orders - a.orders;
      return b.since - a.since;
    });
    return list;
  }

  function viewUsers() {
    var list = filteredUsers();
    var pages = Math.max(1, Math.ceil(list.length / ui.per));
    if (ui.page > pages) ui.page = pages;
    var slice = list.slice((ui.page - 1) * ui.per, ui.page * ui.per);

    var rows = slice.map(function (u) {
      return '<tr class="is-click" data-act="open-user" data-id="' + u.id + '">' +
        '<td data-label="کاربر"><span class="adm-cell-user">' + avatar(u, 34) +
          "<span><b>" + esc(u.name) + "</b><i>" + esc(u.bio || "—") + "</i></span>" + roleBadge(u) + "</span></td>" +
        '<td data-label="تماس" dir="ltr">' + contactOf(u) + "</td>" +
        '<td data-label="سفارش‌ها">' + fa(u.orders) + "</td>" +
        '<td data-label="هزینه">' + (u.spent ? money(u.spent) : "—") + "</td>" +
        '<td data-label="کیف پول">' + money(u.balance) + "</td>" +
        '<td data-label="عضویت">' + dShort(u.since) + "</td>" +
        '<td data-label="وضعیت">' + statusBadge(u) + "</td>" +
        "</tr>";
    }).join("");

    return (
      '<section class="db-card"><h2 class="db-h">کاربران ' + '<span class="db-count">(' + fa(list.length) + ")</span></h2>" +
      '<div class="adm-toolbar">' +
        '<div class="adm-search">' + svg("i-search") + '<input id="adm-q" type="search" placeholder="جستجو در نام، شماره و ایمیل…" value="' + esc(ui.q) + '" maxlength="60"></div>' +
        '<select class="adm-select" id="adm-role" aria-label="فیلتر نقش">' +
          '<option value="all"' + (ui.role === "all" ? " selected" : "") + ">همه نقش‌ها</option>" +
          '<option value="staff"' + (ui.role === "staff" ? " selected" : "") + ">مدیرها</option>" +
          '<option value="user"' + (ui.role === "user" ? " selected" : "") + ">کاربران عادی</option></select>" +
        '<select class="adm-select" id="adm-status" aria-label="فیلتر وضعیت">' +
          '<option value="all"' + (ui.status === "all" ? " selected" : "") + ">همه وضعیت‌ها</option>" +
          '<option value="active"' + (ui.status === "active" ? " selected" : "") + ">فعال</option>" +
          '<option value="banned"' + (ui.status === "banned" ? " selected" : "") + ">مسدود</option></select>" +
        '<select class="adm-select" id="adm-sort" aria-label="مرتب‌سازی">' +
          '<option value="newest"' + (ui.sort === "newest" ? " selected" : "") + ">جدیدترین عضویت</option>" +
          '<option value="oldest"' + (ui.sort === "oldest" ? " selected" : "") + ">قدیمی‌ترین عضویت</option>" +
          '<option value="spent"' + (ui.sort === "spent" ? " selected" : "") + ">بیشترین خرید</option>" +
          '<option value="orders"' + (ui.sort === "orders" ? " selected" : "") + ">بیشترین سفارش</option></select>" +
      "</div>" +
      '<div class="db-tw"><table class="db-table"><thead><tr><th>کاربر</th><th>تماس</th><th>سفارش‌ها</th><th>هزینه</th><th>کیف پول</th><th>عضویت</th><th>وضعیت</th></tr></thead><tbody>' +
        (rows || '<tr><td colspan="7" style="text-align:center;padding:26px">کاربری با این مشخصات پیدا نشد.</td></tr>') +
      "</tbody></table></div>" +
      (pages > 1
        ? '<div class="adm-pager">' +
          '<button type="button" class="db-btn is-ghost" data-act="page" data-id="' + (ui.page - 1) + '"' + (ui.page <= 1 ? " disabled" : "") + ">قبلی</button>" +
          "<span>صفحه " + fa(ui.page) + " از " + fa(pages) + "</span>" +
          '<button type="button" class="db-btn is-ghost" data-act="page" data-id="' + (ui.page + 1) + '"' + (ui.page >= pages ? " disabled" : "") + ">بعدی</button></div>"
        : "") +
      "</section>"
    );
  }

  function viewMessages() {
    var rows = messages.map(function (m) {
      return '<tr class="is-click" data-act="open-msg" data-id="' + m.id + '">' +
        '<td data-label="فرستنده"><b>' + esc(m.name) + "</b></td>" +
        '<td data-label="نوع">' + kindBadge(m.kind) + "</td>" +
        '<td data-label="موضوع">' + esc(m.subject) + "</td>" +
        '<td data-label="تاریخ">' + dFull(m.at) + "</td>" +
        '<td data-label="وضعیت">' + (m.done ? '<span class="db-badge is-ok">بررسی شده</span>' : '<span class="db-badge is-wait">بررسی نشده</span>') + "</td>" +
        "</tr>";
    }).join("");
    return '<section class="db-card"><h2 class="db-h">پیام‌های تماس و تدریس <span class="db-count">(' + fa(messages.length) + ")</span></h2>" +
      '<div class="db-tw"><table class="db-table"><thead><tr><th>فرستنده</th><th>نوع</th><th>موضوع</th><th>تاریخ</th><th>وضعیت</th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="5" style="text-align:center;padding:26px">پیامی ثبت نشده است.</td></tr>') +
      "</tbody></table></div></section>";
  }
  function kindBadge(k) {
    return k === "teach" ? '<span class="db-badge is-wait">تدریس</span>'
         : k === "other" ? '<span class="db-badge">پیشنهاد</span>'
         : '<span class="db-badge is-ok">پشتیبانی</span>';
  }
  var DEPT_FA = { tech: "پشتیبانی فنی", edu: "آموزشی و مشاوره دوره", fin: "مالی و پرداخت", other: "پیشنهاد و انتقاد" };
  var PRIO_FA = { low: "کم", mid: "متوسط", high: "زیاد" };

  /* =====================================================
     render + routing
     ===================================================== */
  function render(keepScroll) {
    if (MODE === "denied") { renderDenied(); return; }
    var html;
    if (MODE === "loading") {
      html = '<section class="db-card"><p class="lead">در حال اتصال…</p></section>';
    } else if (ui.route === "users") html = viewUsers();
    else if (ui.route === "orders") html = viewOrders();
    else if (ui.route === "messages") html = viewMessages();
    else if (ui.route === "tickets") html = viewTickets();
    else if (ui.route === "coupons") html = viewCoupons();
    else if (ui.route === "courses") html = viewCourses();
    else if (ui.route === "comments") html = viewComments();
    else if (ui.route === "articles") html = viewArticles();
    else if (ui.route === "log") html = viewLog();
    else if (ui.route === "api") html = viewApi();
    else if (ui.route === "settings") html = viewSettings();
    else html = viewStats();
    document.title = TITLES[ui.route] + " — مدیریت سبزلرن";
    main.innerHTML = html;
    markNav();
    if (!keepScroll) window.scrollTo(0, 0);
    /* the API section probes lazily on its first render */
    if (ui.route === "api" && MODE === "online" && !apiProbing && !apiProbes.length && !apiStatus) probeApi();
    /* settings load lazily too (also needed by the API section's OTP form) */
    if ((ui.route === "settings" || ui.route === "api") && MODE === "online" && !settingsLoading && !siteSettings) loadSiteSettings();
  }

  function renderDenied() {
    document.title = "دسترسی محدود — مدیریت سبزلرن";
    main.innerHTML =
      '<section class="db-card" style="text-align:center;padding:40px 24px">' +
        '<span class="db-stat-ic" style="margin:0 auto 14px">' + svg("i-lock") + "</span>" +
        "<h2>این بخش فقط برای مدیر سایت است</h2>" +
        '<p class="lead" style="max-width:420px;margin:10px auto 0">حساب شما (<b>' + esc(user.name) + '</b>) دسترسی مدیریتی ندارد. اگر باید مدیر شوید، از یک حساب مدیر دیگر نقش شما را ارتقا دهید یا با پشتیبانی تماس بگیرید.</p>' +
        '<div style="display:flex;gap:10px;justify-content:center;margin-top:20px;flex-wrap:wrap">' +
          '<a href="index.html" class="db-btn is-primary" style="text-decoration:none">صفحه اصلی</a>' +
          '<a href="account.html" class="db-btn is-ghost" style="text-decoration:none">پنل کاربری</a>' +
        "</div></section>";
    setModeChip();
  }

  function markNav() {
    $$("#db-nav a").forEach(function (a) {
      if (a.getAttribute("data-r") === ui.route) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
  }

  window.addEventListener("hashchange", function () {
    var r = (location.hash || "#stats").replace("#", "");
    if (!ROUTES[r]) r = "stats";
    if (r !== ui.route) { ui.route = r; ui.page = 1; render(); }
  });

  /* =====================================================
     user detail modal
     ===================================================== */
  function openUser(id) {
    ui.tab = "profile";
    openModal({ title: "جزئیات کاربر", wide: true, cancel: null, body: '<p class="lead">در حال دریافت…</p>' });
    fetchDetail(id).then(function (d) {
      var m = cur();
      if (!m) return;
      m.detail = d;
      paintUser(d);
    }).catch(function (err) {
      var m = cur();
      if (m) m.form.querySelector(".dm-body").innerHTML = '<p class="lead">' + esc(err.message || "خطا در دریافت اطلاعات") + "</p>";
    });
  }

  function paintUser(d) {
    var m = cur();
    if (!m) return;
    var u = d.user;
    var t = $("#db-m-t", m.form);
    if (t) t.textContent = "کاربر: " + u.name;

    var tabs = [["profile", "پروفایل"], ["orders", "سفارش‌ها (" + fa(u.orders) + ")"], ["licenses", "لایسنس‌ها (" + fa(u.licenses) + ")"], ["tickets", "تیکت‌ها (" + fa(u.tickets) + ")"], ["txs", "تراکنش‌ها (" + fa((d.txs || []).length) + ")"]];
    m.form.querySelector(".dm-body").innerHTML =
      '<div class="adm-head">' + avatar(u, 52) +
        '<div class="adm-head-info"><b>' + esc(u.name) + "</b><span>" + esc(contactOf(u)) + "</span></div>" +
        "<div>" + roleBadge(u) + " " + statusBadge(u) + " " + (u.provider === "gmail" ? '<span class="db-badge is-wait">جیمیل</span>' : '<span class="db-badge">موبایل</span>') + "</div>" +
      "</div>" +
      '<div class="adm-acts">' +
        (u.isStaff
          ? '<button type="button" class="db-btn is-ghost" data-act="role" data-id="' + u.id + '">' + svg("i-user") + "سلب نقش مدیر</button>"
          : '<button type="button" class="db-btn is-ghost" data-act="role" data-id="' + u.id + '">' + svg("i-shield") + "ارتقا به مدیر</button>") +
        (u.isActive
          ? '<button type="button" class="db-btn is-danger" data-act="ban" data-id="' + u.id + '">' + svg("i-lock") + "مسدودسازی حساب</button>"
          : '<button type="button" class="db-btn is-ghost" data-act="ban" data-id="' + u.id + '">' + svg("i-check") + "رفع مسدودی</button>") +
        '<button type="button" class="db-btn is-ghost" data-act="wallet" data-id="' + u.id + '">' + svg("i-wallet") + "کیف پول (" + money(u.balance) + ")</button>" +
        '<button type="button" class="db-btn is-danger" data-act="del" data-id="' + u.id + '">' + svg("i-trash") + "حذف حساب</button>" +
      "</div>" +
      '<div class="adm-tabs" role="tablist">' +
        tabs.map(function (x) { return '<button type="button" role="tab" data-act="tab" data-tab="' + x[0] + '" aria-selected="' + (ui.tab === x[0]) + '">' + x[1] + "</button>"; }).join("") +
      "</div>" +
      '<div class="adm-tab-body">' + tabBody(d) + "</div>";
  }

  function tabBody(d) {
    var u = d.user;
    if (ui.tab === "profile") {
      var colors = App.AVATAR_COLORS.map(function (c, i) {
        return '<button type="button" data-act="color" data-id="' + i + '" style="width:26px;height:26px;border-radius:50%;background:' + c + ';border:2px solid ' + (u.avatarColor === i ? "var(--db-text)" : "transparent") + '" aria-label="رنگ ' + fa(i + 1) + '"></button>';
      }).join("");
      return (
        '<div class="adm-kv">' +
          "<div>نقش<b>" + (u.isStaff ? "مدیر" : "کاربر عادی") + "</b></div>" +
          "<div>وضعیت<b>" + (u.isActive ? "فعال" : "مسدود") + "</b></div>" +
          "<div>عضویت<b>" + dFull(u.since) + "</b></div>" +
          "<div>رمز عبور<b>" + (u.hasPassword ? "دارد" : "ندارد") + "</b></div>" +
          "<div>سفارش‌ها<b>" + fa(u.orders) + "</b></div>" +
          "<div>مجموع خرید<b>" + (u.spent ? money(u.spent) + " تومان" : "—") + "</b></div>" +
        "</div>" +
        '<div class="db-f" data-f="name"><label for="af-name">نام و نام خانوادگی</label><input class="db-in" id="af-name" name="name" value="' + esc(u.name) + '" maxlength="60"><p class="db-ferr" role="alert"></p></div>' +
        '<div class="db-f" data-f="email"><label for="af-email">ایمیل</label><input class="db-in" id="af-email" name="email" value="' + esc(u.email || "") + '" dir="ltr" maxlength="80"><p class="db-ferr" role="alert"></p></div>' +
        '<div class="db-f" data-f="bio"><label for="af-bio">درباره من</label><input class="db-in" id="af-bio" name="bio" value="' + esc(u.bio || "") + '" maxlength="80"><p class="db-ferr" role="alert"></p></div>' +
        '<div class="db-f" data-f="avatarColor"><label>رنگ آواتار</label><div class="adm-presets">' + colors + "</div>" +
          '<input type="hidden" name="avatarColor" value="' + (u.avatarColor || 0) + '"><p class="db-ferr" role="alert"></p></div>' +
        '<div class="db-f" data-f="password"><label for="af-pass">تعیین رمز عبور جدید (اختیاری)</label><input class="db-in" id="af-pass" name="password" type="password" dir="ltr" placeholder="حداقل ۶ کاراکتر" maxlength="64" autocomplete="new-password"><p class="db-ferr" role="alert"></p></div>' +
        '<p class="adm-note">تغییر نقش، مسدودسازی، کیف پول و حذف حساب با دکمه‌های بالای همین پنجره انجام می‌شود.</p>'
      );
    }
    if (ui.tab === "orders") {
      return '<div class="db-tw"><table class="db-table"><thead><tr><th>کد سفارش</th><th>دوره‌ها</th><th>مبلغ</th><th>تاریخ</th></tr></thead><tbody>' +
        ((d.orders || []).map(function (o) {
          return "<tr><td>" + esc(o.code) + "</td><td>" + esc((o.items || []).map(function (x) { return x.title; }).join("، ")) + "</td><td>" + money(o.total) + "</td><td>" + dShort(o.at) + "</td></tr>";
        }).join("") || '<tr><td colspan="4" style="text-align:center;padding:20px">سفارشی ثبت نشده است.</td></tr>') +
        "</tbody></table></div>";
    }
    if (ui.tab === "licenses") {
      return '<div class="db-tw"><table class="db-table"><thead><tr><th>کد لایسنس</th><th>دوره</th><th>وضعیت</th><th>تاریخ</th></tr></thead><tbody>' +
        ((d.licenses || []).map(function (l) {
          return "<tr><td>" + esc(l.code) + "</td><td>" + esc(l.title) + '</td><td><span class="db-badge is-ok">فعال</span></td><td>' + dShort(l.at) + "</td></tr>";
        }).join("") || '<tr><td colspan="4" style="text-align:center;padding:20px">لایسنسی صادر نشده است.</td></tr>') +
        "</tbody></table></div>";
    }
    if (ui.tab === "tickets") {
      return (d.tickets || []).map(function (tk) {
        return '<div class="adm-tk"><b>' + esc(tk.subject) + "</b> — <span class=\"db-badge " + (tk.status === "open" ? "is-wait" : "is-off") + '">' + (tk.status === "open" ? "باز" : "بسته") + "</span>" +
          '<div style="color:var(--db-muted);font-size:11px">' + esc(DEPT_FA[tk.dept] || tk.dept) + " · اولویت " + esc(PRIO_FA[tk.prio] || tk.prio) + " · " + dFull(tk.at) + "</div>" +
          (tk.messages || []).map(function (m) {
            return '<div class="adm-tk' + (m.isSupport ? " is-support" : "") + '" style="margin-top:8px"><b>' + (m.isSupport ? "پشتیبانی" : "کاربر") + ":</b> " + esc(m.text) + "</div>";
          }).join("") +
          "</div>";
      }).join("") || '<p class="lead">تیکتی ثبت نشده است.</p>';
    }
    /* txs */
    return '<div class="db-tw"><table class="db-table"><thead><tr><th>شناسه</th><th>توضیح</th><th>مبلغ</th><th>تاریخ</th></tr></thead><tbody>' +
      ((d.txs || []).map(function (t) {
        return "<tr><td>" + esc(t.id) + "</td><td>" + esc(t.note || (t.kind === "adjust" ? "تعدیل توسط مدیر" : "شارژ کیف پول")) + '</td><td style="color:' + (t.amount >= 0 ? "var(--green)" : "#c24141") + '">' + money(t.amount) + "</td><td>" + dShort(t.at) + "</td></tr>";
      }).join("") || '<tr><td colspan="4" style="text-align:center;padding:20px">تراکنشی ثبت نشده است.</td></tr>') +
      "</tbody></table></div>";
  }

  function refreshUserRow(u) {
    var i = users.findIndex(function (x) { return x.id === u.id; });
    if (i > -1) users[i] = u;
  }

  function applyPatch(id, patch, form, doneMsg) {
    patchUser(id, patch).then(function (res) {
      if (res.ok) {
        refreshUserRow(res.data.user);
        if (MODE === "demo") { stats = demoStats(); }
        App.toast(doneMsg || "ذخیره شد ✓", "success");
        refreshOpenDetail(id);
        render(true);
      } else if (form) {
        showErrors(form, res.data && res.data.errors || { name: res.data && res.data.error || "خطا در ذخیره" });
      }
    });
  }

  /* if the detail modal of this user is anywhere in the stack, repaint it */
  function refreshOpenDetail(id) {
    fetchDetail(id).then(function (d) {
      var m = cur();
      if (m && m.detail && m.detail.user.id === id) { m.detail = d; paintUser(d); }
    });
  }

  function walletModal(id) {
    var row = users.filter(function (u) { return u.id === id; })[0];
    if (!row) return;
    openModal({
      title: "تنظیم کیف پول — " + esc(row.name),
      submit: "ثبت تراکنش",
      body:
        '<div class="db-f" data-f="sign"><label>نوع تراکنش</label><div class="adm-presets">' +
          '<button type="button" data-act="sign" data-id="add" style="border-color:var(--green);color:var(--green-dark)">افزودن اعتبار</button>' +
          '<button type="button" data-act="sign" data-id="cut">کسر اعتبار</button></div>' +
          '<input type="hidden" name="sign" value="add"><p class="db-ferr" role="alert"></p></div>' +
        '<div class="db-f" data-f="walletDelta"><label for="af-amount">مبلغ (تومان)</label><input class="db-in" id="af-amount" name="walletDelta" inputmode="numeric" dir="ltr" placeholder="مثلاً 500000" maxlength="12">' +
          '<div class="adm-presets">' + [100000, 500000, 1000000, 5000000].map(function (n) { return '<button type="button" data-act="preset" data-id="' + n + '">' + money(n) + "</button>"; }).join("") + "</div>" +
          '<p class="db-ferr" role="alert"></p></div>' +
        '<div class="db-f" data-f="walletNote"><label for="af-note">توضیح (در تراکنش‌های کاربر ثبت می‌شود)</label><input class="db-in" id="af-note" name="walletNote" maxlength="120" placeholder="مثلاً: هدیه مدیر / اصلاح پرداخت"><p class="db-ferr" role="alert"></p></div>' +
        '<p class="adm-note">موجودی فعلی: <b>' + money(row.balance) + " تومان</b></p>",
      onAct: function (act, val, el, form) {
        if (act === "preset") { form.querySelector('[name="walletDelta"]').value = String(val); }
        if (act === "sign") {
          form.querySelector('[name="sign"]').value = val;
          $$('[data-act="sign"]', form).forEach(function (b) { b.style.borderColor = ""; b.style.color = ""; });
          el.style.borderColor = "var(--green)"; el.style.color = "var(--green-dark)";
        }
      },
      onSubmit: function (v, form) {
        var amount = parseInt(enNum(v.walletDelta).replace(/\D/g, ""), 10);
        if (!amount || amount <= 0) return { walletDelta: "مبلغ را درست وارد کنید." };
        patchUser(id, { walletDelta: v.sign === "cut" ? -amount : amount, walletNote: v.walletNote }).then(function (res) {
          if (res.ok) {
            refreshUserRow(res.data.user);
            if (MODE === "demo") stats = demoStats();
            App.toast("تراکنش کیف پول ثبت شد ✓", "success");
            closeModal();          /* pop the wallet modal — detail modal shows again */
            refreshOpenDetail(id);
            render(true);
          } else showErrors(form, res.data && res.data.errors || {});
        });
        return false;
      }
    });
  }

  /* =====================================================
     messages modal
     ===================================================== */
  function openMsg(id) {
    var m = messages.filter(function (x) { return x.id === id; })[0];
    if (!m) return;
    openModal({
      title: esc(m.subject),
      submit: null,
      cancel: null,
      body:
        '<div class="adm-kv">' +
          "<div>فرستنده<b>" + esc(m.name) + "</b></div>" +
          '<div>ایمیل<b dir="ltr">' + esc(m.email) + "</b></div>" +
          "<div>نوع<b>" + (m.kind === "teach" ? "تدریس" : m.kind === "other" ? "پیشنهاد" : "پشتیبانی") + "</b></div>" +
          "<div>تاریخ<b>" + dFull(m.at) + "</b></div>" +
        "</div>" +
        '<div class="adm-msg">' + esc(m.message) + "</div>" +
        '<div class="adm-acts">' +
          '<button type="button" class="db-btn ' + (m.done ? "is-ghost" : "is-primary") + '" data-act="msg-done" data-id="' + m.id + '">' + svg("i-check") + (m.done ? "علامت به عنوان بررسی‌نشده" : "بررسی شد") + "</button>" +
          '<button type="button" class="db-btn is-danger" data-act="msg-del" data-id="' + m.id + '">' + svg("i-trash") + "حذف پیام</button>" +
          '<a class="db-btn is-ghost" href="mailto:' + esc(m.email) + '" style="text-decoration:none">' + svg("i-d-mail") + "پاسخ با ایمیل</a>" +
        "</div>",
      onAct: function (act, mid) {
        if (act === "msg-done") {
          var newVal = !m.done;
          setMessage(+mid, newVal).then(function () {
            m.done = newVal;
            if (MODE === "demo") { messages = demo.messages.slice(); stats = demoStats(); }
            else loadAll().then(function () { render(true); });
            App.toast(newVal ? "پیام بررسی‌شده علامت خورد ✓" : "به حالت بررسی‌نشده برگشت", "info");
            closeModal();
            renderSide();
            render(true);
          });
        }
        if (act === "msg-del") {
          confirmBox("حذف پیام", "این پیام برای همیشه حذف می‌شود. مطمئن هستید؟", "حذف", function () {
            deleteMessage(+mid).then(function () {
              if (MODE === "demo") { demo.messages = demo.messages.filter(function (x) { return x.id !== +mid; }); demoSave(); messages = demo.messages.slice(); stats = demoStats(); }
              else messages = messages.filter(function (x) { return x.id !== +mid; });
              App.toast("پیام حذف شد", "info");
              while (stack.length) closeModal();
              renderSide();
              render(true);
            });
          });
        }
      }
    });
  }

  /* =====================================================
     events (delegated on main)
     ===================================================== */
  main.addEventListener("click", function (e) {
    var el = e.target.closest("[data-act]");
    if (!el) return;
    var act = el.getAttribute("data-act"), id = el.getAttribute("data-id");

    switch (act) {
      case "open-user": openUser(+id); break;
      case "open-msg": openMsg(+id); break;
      case "open-ticket": openTicket(id); break;
      case "open-order": openOrder(id); break;
      case "ticket-reply": (function (code) {
        var box = document.getElementById("adm-reply");
        var text = box ? box.value.trim() : "";
        if (text.length < 2) { App.toast("متن پاسخ را بنویسید.", "error"); return; }
        api.adminReplyTicket(code, text).then(function (res) {
          if (res.ok) { App.toast("پاسخ ارسال شد و به کاربر اطلاع داده شد.", "success"); closeModal(); loadAll().then(function () { render(true); }); }
          else App.toast((res.data && res.data.error) || "ارسال نشد.", "error");
        });
      })(id); break;
      case "ticket-close": api.adminTicketStatus(id, "close").then(function (res) { if (res.ok) { loadAll().then(function () { render(true); }); } }); break;
      case "comment-toggle": (function (cid) {
        var c = comments.filter(function (x) { return x.id === +cid; })[0];
        api.adminSetComment(+cid, !(c && c.approved)).then(function (res) {
          if (res.ok) loadAll().then(function () { render(true); });
        });
      })(id); break;
      case "comment-del": api.adminDeleteComment(+id).then(function (res) {
        if (res.ok) loadAll().then(function () { render(true); });
      }); break;
      case "ticket-reopen": api.adminTicketStatus(id, "reopen").then(function (res) { if (res.ok) { loadAll().then(function () { render(true); }); } }); break;
      case "coupon-toggle": api.adminPatchCoupon(id, { active: !(coupons.filter(function (c) { return c.code === id; })[0] || {}).active }).then(function (res) {
        if (res.ok) { App.toast("وضعیت کد تغییر کرد.", "success"); loadAll().then(function () { render(true); }); }
        else App.toast((res.data && res.data.error) || "خطا", "error");
      }); break;
      case "coupon-del": api.adminDeleteCoupon(id).then(function (res) {
        if (res.ok) { App.toast("کد حذف شد.", "success"); loadAll().then(function () { render(true); }); }
        else App.toast((res.data && res.data.error) || "خطا", "error");
      }); break;
      case "course-save": (function (cid) {
        var row = document.querySelector('tr[data-id="' + cid + '"]');
        var offEl = row.querySelector("[data-off-input]");
        var stEl = row.querySelector("[data-status-select]");
        var patch = {};
        if (offEl) patch.offNum = Math.max(0, Math.min(90, +offEl.value || 0));
        if (stEl) patch.status = stEl.value;
        api.adminPatchCourse(cid, patch).then(function (res) {
          if (res.ok) { App.toast("دوره به‌روزرسانی شد.", "success"); loadAll().then(function () { render(true); }); }
          else App.toast((res.data && res.data.error) || "خطا", "error");
        });
      })(id); break;
      case "course-add": openCourseEditor(null); break;
      case "course-edit": openCourseEditor(id); break;
      case "course-del": (function (cid) {
        var c = courses.filter(function (x) { return x.id === cid; })[0];
        openModal({
          title: "حذف دوره", danger: true, submit: "حذف قطعی دوره",
          body: "<p class=\"lead\">دوره «" + esc(c ? c.title : cid) + "» حذف می‌شود؛ دیدگاه‌ها و لایک‌های آن هم پاک می‌شوند ولی سفارش‌های قبلی دست‌نخورده می‌مانند. مطمئنید؟</p>",
          onSubmit: function () {
            api.adminDeleteCourse(cid).then(function (res) {
              if (res.ok) { App.toast("دوره حذف شد.", "success"); closeModal(); loadAll().then(function () { render(true); }); }
              else App.toast((res.data && res.data.error) || "خطا", "error");
            });
            return false;
          },
        });
      })(id); break;
      case "page": ui.page = +id; render(true); break;
      case "tfilter": ticketFilter = id; render(true); break;
      case "api-reprobe": probeApi(); break;
      case "st-upload": { var fEl = $("#st-file"); if (fEl) fEl.click(); break; }
      case "st-save": saveSiteSettings(); break;
      case "otp-save": saveOtpMode(); break;
    }
  });
  main.addEventListener("input", function (e) {
    if (e.target.id === "adm-q") {
      ui.q = e.target.value;
      ui.page = 1;
      render(true);
      var q = $("#adm-q");
      if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
    }
    if (e.target.id === "adm-tq") {
      ticketQ = e.target.value;
      render(true);
      var tq = $("#adm-tq");
      if (tq) { tq.focus(); tq.setSelectionRange(tq.value.length, tq.value.length); }
    }
    if (e.target.id === "adm-oq") {
      orderQ = e.target.value;
      render(true);
      var oq = $("#adm-oq");
      if (oq) { oq.focus(); oq.setSelectionRange(oq.value.length, oq.value.length); }
    }
  });
  main.addEventListener("submit", function (e) {
    if (e.target.id === "adm-coupon-form") {
      e.preventDefault();
      var code = ($("#cp-code").value || "").trim();
      var percent = +($("#cp-percent").value || 0);
      api.adminAddCoupon(code, percent).then(function (res) {
        if (res.ok) {
          App.toast("کد تخفیف ساخته شد.", "success");
          $("#cp-code").value = ""; $("#cp-percent").value = "";
          loadAll().then(function () { render(true); });
        } else {
          var er = (res.data && res.data.errors) || {};
          App.toast(er.code || er.percent || (res.data && res.data.error) || "خطا", "error");
        }
      });
    }
  });
  main.addEventListener("change", function (e) {
    if (e.target.id === "adm-role") { ui.role = e.target.value; ui.page = 1; render(true); }
    if (e.target.id === "adm-status") { ui.status = e.target.value; ui.page = 1; render(true); }
    if (e.target.id === "adm-sort") { ui.sort = e.target.value; render(true); }
    if (e.target.id === "adm-tstatus") { ticketFilter = e.target.value; render(true); }
    if (e.target.id === "adm-ostatus") { orderFilter = e.target.value; render(true); }
    if (e.target.id === "st-file") uploadSiteImage(e.target.files[0], "st-logo", "st-logo-prev");
  });

  /* modal actions (role/ban/wallet/delete/tabs/color…) live inside openModal's onAct,
     but tabs + color + profile-submit need the detail context: */
  var MODAL_ACTS = {
    tab: function (el) {
      ui.tab = el.getAttribute("data-tab");
      cur().form.querySelectorAll('[role="tab"]').forEach(function (b) {
        b.setAttribute("aria-selected", b.getAttribute("data-tab") === ui.tab ? "true" : "false");
      });
      cur().form.querySelector(".adm-tab-body").innerHTML = tabBody(cur().detail);
    },
    color: function (el) {
      cur().form.querySelector('[name="avatarColor"]').value = el.getAttribute("data-id");
      cur().form.querySelectorAll('[data-act="color"]').forEach(function (b) { b.style.borderColor = "transparent"; });
      el.style.borderColor = "var(--db-text)";
    }
  };

  /* intercept data-act clicks inside the *user detail* modal specifically */
  modalRoot.addEventListener("click", function (e) {
    if (!cur() || !cur().detail) return;
    var el = e.target.closest("[data-act]");
    if (!el) return;
    var act = el.getAttribute("data-act"), id = el.getAttribute("data-id");
    var u = cur().detail.user;
    var form = cur().form;

    if (MODAL_ACTS[act]) { MODAL_ACTS[act](el); return; }

    if (act === "role") {
      patchUser(u.id, { isStaff: !u.isStaff }).then(function (res) {
        if (res.ok) {
          refreshUserRow(res.data.user);
          App.toast(res.data.user.isStaff ? "کاربر مدیر شد ✓" : "نقش مدیر سلب شد", "info");
          refreshOpenDetail(u.id);
          render(true);
        } else App.toast(res.data && res.data.error || "خطا", "error");
      });
    }
    if (act === "ban") {
      var banning = u.isActive;
      confirmBox(banning ? "مسدودسازی حساب" : "رفع مسدودی",
        banning ? "با مسدودسازی، «" + esc(u.name) + "» دیگر نمی‌تواند وارد شود و توکن‌های فعلی‌اش باطل می‌شوند." : "کاربر دوباره می‌تواند وارد حسابش شود.",
        banning ? "مسدود کن" : "رفع مسدودی",
        function () {
          patchUser(u.id, { isActive: !banning }).then(function (res) {
            if (res.ok) {
              refreshUserRow(res.data.user);
              App.toast(banning ? "حساب مسدود شد" : "مسدودی برداشته شد ✓", banning ? "info" : "success");
              refreshOpenDetail(u.id);
              render(true);
            }
          });
        });
    }
    if (act === "wallet") walletModal(u.id);
    if (act === "del") {
      confirmBox("حذف حساب کاربری",
        "حساب «" + esc(u.name) + "» و تمام سفارش‌ها، تیکت‌ها و داده‌های آن برای همیشه حذف می‌شود. این کار بازگشت‌پذیر نیست.",
        "حذف می‌کنم",
        function () {
          deleteUser(u.id).then(function (res) {
            users = users.filter(function (x) { return x.id !== u.id; });
            if (MODE === "demo") stats = demoStats(); else loadAll();
            App.toast("حساب «" + (res.data && res.data.deleted || "") + "» حذف شد", "info");
            while (stack.length) closeModal();
            render(true);
          });
        });
    }
  });

  /* profile submit (inside the user-detail modal form) */
  modalRoot.addEventListener("submit", function (e) {
    if (!cur() || !cur().detail) return;
    if (!e.target.classList.contains("db-modal")) return;
    var form = cur().form;
    if (!form.querySelector('[name="name"]')) return;
    e.preventDefault();
    clearErrors(form);
    var v = readForm(form);
    var patch = { name: v.name, email: v.email, bio: v.bio, avatarColor: +(v.avatarColor || 0) };
    if (v.password) {
      if (v.password.length < 6) return showErrors(form, { password: "رمز عبور باید حداقل ۶ کاراکتر باشد." });
      patch.password = v.password;
    }
    applyPatch(cur().detail.user.id, patch, form, "پروفایل ذخیره شد ✓");
  });

  /* wallet modal submits through openModal's own onSubmit; profile modal submits
     are routed above. nothing else to bind. */

  /* =====================================================
     chrome: theme, burger, date
     ===================================================== */
  $("#db-date").textContent = dLong(Date.now());
  var themeBtn = $("#db-theme");
  function paintTheme() {
    var dark = document.documentElement.getAttribute("data-theme") === "dark";
    themeBtn.setAttribute("aria-pressed", dark ? "true" : "false");
    themeBtn.innerHTML = svg(dark ? "i-sun" : "i-moon");
  }
  themeBtn.addEventListener("click", function () {
    var dark = document.documentElement.getAttribute("data-theme") === "dark";
    if (dark) document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", "dark");
    try { localStorage.setItem("sabz_theme", dark ? "light" : "dark"); } catch (e) { /* ignore */ }
    paintTheme();
  });
  paintTheme();

  var side = $("#db-side"), scrim = $("#db-scrim"), burger = $("#db-burger"), sideOpen = false;
  function setDrawer(open) {
    if (open === sideOpen) return;
    sideOpen = open;
    side.classList.toggle("is-open", open);
    scrim.classList.toggle("is-show", open);
    burger.setAttribute("aria-expanded", open ? "true" : "false");
    document.body.style.overflow = open ? "hidden" : "";
  }
  burger.addEventListener("click", function () { setDrawer(!sideOpen); });
  scrim.addEventListener("click", function () { setDrawer(false); });
  $("#db-side-close").addEventListener("click", function () { setDrawer(false); });

  /* auth changes (logout in another tab) → back to the login gate */
  App.on("auth:change", function (u) {
    if (!u && MODE !== "demo") api.adminLogout().then(function () { renderGate(); });
  });

  boot();
})();
