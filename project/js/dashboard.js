/* =====================================================
   SabzLearn — User dashboard (account.html)
   Hash routes: #home #courses #orders #licenses #wallet
                #tickets #qa #profile
                + "coming soon" panels (#specials #videos …)
   Signed-in users sync with the Django backend through
   api.js; offline everything falls back to localStorage.
   Guard: signed-out visitors go to login.
   ===================================================== */
(function () {
  "use strict";

  var D = window.SITE_DATA || { courses: [], findCourse: function () { return null; } };
  var IMG = "assets/img/";
  var user = App.auth.user();

  /* ---------- auth guard ---------- */
  function loginBack() {
    var safeHash = /^#[a-z0-9-]+$/.test(location.hash) ? location.hash : "";
    location.replace("login.html?next=" + encodeURIComponent("account.html" + safeHash));
  }
  if (!user) {
    if (App.api && App.api.token()) {
      /* a bridge token exists but the cached profile isn't there yet —
         the session pull is running in the background, so give it a
         moment instead of bouncing a signed-in user to the login page.
         A dead/revoked token lands on login.html?next=account.html. */
      var settled = false;
      App.on("me:sync", function () { if (!settled) { settled = true; location.reload(); } });
      App.on("auth:change", function (u) { if (!u && !settled) { settled = true; loginBack(); } });
      setTimeout(function () { if (!settled) { settled = true; loginBack(); } }, 3500);
      return;
    }
    loginBack();
    return;
  }

  var $ = App.$, esc = App.esc, fa = App.faNum, money = App.money;
  var UID = App.auth.uid();

  function svg(name) { return '<svg class="ic" aria-hidden="true"><use href="#' + name + '"/></svg>'; }
  function key(k) { return k + "_" + UID; }
  function get(k, def) { return App.store.get(key(k), def); }
  function put(k, v) { return App.store.set(key(k), v); }

  /* ---------- dates (Jalali) ---------- */
  var fmtLong, fmtShort, fmtTime;
  try {
    fmtLong = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    fmtShort = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { year: "numeric", month: "2-digit", day: "2-digit" });
    fmtTime = new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit" });
  } catch (e) { /* very old browser: fall back below */ }
  function dLong(ts) {
    try {
      var p = {};
      fmtLong.formatToParts(new Date(ts)).forEach(function (x) { p[x.type] = x.value; });
      return p.weekday + " " + p.day + " " + p.month + " " + p.year;
    } catch (e) { return new Date(ts).toLocaleDateString("fa-IR"); }
  }
  function dShort(ts) { try { return fmtShort.format(new Date(ts)); } catch (e) { return new Date(ts).toLocaleDateString("fa-IR"); } }
  function dTime(ts) { try { return fmtTime.format(new Date(ts)); } catch (e) { return ""; } }
  function dFull(ts) { return dShort(ts) + " — " + dTime(ts); }

  /* ---------- small helpers ---------- */
  function opt(v, label, cur) { return '<option value="' + esc(v) + '"' + (String(cur) === String(v) ? " selected" : "") + ">" + esc(label) + "</option>"; }
  function fld(name, label, control, extra) {
    return '<div class="db-f" data-f="' + name + '"><label for="f-' + name + '">' + label + "</label>" + control + (extra || "") + '<p class="db-ferr" role="alert"></p></div>';
  }
  function pw(name, label, placeholder) {
    return fld(name, label,
      '<div class="db-pw"><input class="db-in" id="f-' + name + '" name="' + name + '" type="password" autocomplete="' + (name === "pcur" ? "current-password" : "new-password") + '" placeholder="' + placeholder + '" maxlength="64" dir="rtl">' +
      '<button type="button" data-act="eye" data-for="f-' + name + '" aria-label="نمایش رمز عبور">' + svg("i-eye") + "</button></div>");
  }
  function uniqueId(prefix, list) {
    var id;
    do { id = prefix + (10000 + Math.floor(Math.random() * 89999)); }
    while (list.some(function (x) { return x.id === id; }));
    return id;
  }
  function avatarColor() { return App.AVATAR_COLORS[(user.avatarColor || 0) % App.AVATAR_COLORS.length]; }
  function initial(name) { return esc((name || "د").trim().charAt(0)); }
  function avatar() { return '<span class="db-avatar" style="background:' + avatarColor() + '">' + initial(user.name) + "</span>"; }
  function contactLine() { return user.phone ? fa(user.phone) : (user.email || user.gmail || ""); }

  function courseOf(it) { return (D.findCourse && D.findCourse(it.id)) || it; }
  function coverOf(c) { return IMG + String(c.cover || "c-savad.webp").replace(/\.png$/, ".webp"); }
  function favIds() {
    var ids = [];
    /* like keys hold the owning account's uid as their value */
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf("sabz_like_") === 0) {
          if (localStorage.getItem(k) === UID) ids.push(k.slice(10));
        }
      }
    } catch (e) { /* storage blocked */ }
    return ids.filter(function (id) { return !!(D.findCourse && D.findCourse(id)); });
  }

  /* ---------- static copy (matches the sabzlearn.ir panel) ---------- */
  var NAV = [
    { r: "home", t: "خانه", i: "i-d-home" },
    { r: "courses", t: "دوره‌های من", i: "i-d-bolt" },
    { r: "specials", t: "دوره‌های ویژه", i: "i-d-cube" },
    { r: "orders", t: "سفارش‌های من", i: "i-box" },
    { r: "licenses", t: "لایسنس‌های من", i: "i-shield" },
    { r: "wallet", t: "اشتراک و تراکنش‌ها", i: "i-d-bag" },
    { r: "tickets", t: "تیکت‌ها", i: "i-d-mail" },
    { r: "qa", t: "پرسش و پاسخ‌ها", i: "i-d-qa" },
    { r: "profile", t: "پروفایل من", i: "i-user" },
    { r: "settings", t: "تنظیمات", i: "i-gear" }
  ];
  var SOON = [
    { r: "videos", t: "ویدیوهای من", i: "i-d-video", d: "ویدیوهای ذخیره‌شده و ادامه تماشا، همه در یک‌جا." },
    { r: "ai", t: "سرویس (AI)", i: "i-d-bulb", d: "دستیار هوشمند یادگیری؛ رفع اشکال کد و پاسخ فوری به سوال‌های شما." },
    { r: "podcast", t: "پادکست‌ها", i: "i-d-mic", d: "گفتگو با فعالان صنعت درباره مسیر شغلی، ابزارها و تجربه‌های واقعی بازار کار." },
    { r: "workout", t: "برنامه تمرینی", i: "i-d-folder", d: "برنامه تمرین روزانه و هفتگی برای تثبیت مهارت‌هایی که یاد می‌گیرید." },
    { r: "support24", t: "پشتیبانی اختصاصی", i: "i-d-24", d: "پشتیبانی ۲۴ ساعته ویژه کاربران پرمیوم؛ پاسخ سریع‌تر از همیشه." }
  ];
  var TITLES = {
    home: "خانه", courses: "دوره‌های من", orders: "سفارش‌های من",
    licenses: "لایسنس‌های من", wallet: "اشتراک و تراکنش‌ها",
    tickets: "تیکت‌های من", qa: "سوالات من", profile: "پروفایل من",
    settings: "تنظیمات حساب"
  };
  SOON.forEach(function (s) { TITLES[s.r] = s.t; });
  TITLES.specials = "دوره‌های ویژه";

  var DEPTS = [
    ["tech", "پشتیبانی فنی"],
    ["edu", "آموزشی و مشاوره دوره"],
    ["fin", "مالی و پرداخت"],
    ["other", "پیشنهاد و انتقاد"]
  ];
  var PRIOS = [["low", "کم"], ["mid", "متوسط"], ["high", "زیاد"]];
  function labelOf(list, v) { for (var i = 0; i < list.length; i++) if (list[i][0] === v) return list[i][1]; return "—"; }

  /* ---------- state ---------- */
  var ui = { tab: "mine", ticket: null, filters: {}, showFilters: {} };
  var current = "home";
  var main = $("#db-main");

  /* =====================================================
     SHELL: sidebar · top bar
     ===================================================== */
  function renderSide() {
    $("#db-user").innerHTML =
      avatar() +
      '<div class="db-user-info"><b>' + esc(user.name) + "</b><span>" + esc(contactLine()) + "</span></div>" +
      '<div class="db-user-acts">' +
        '<a href="#profile" class="db-ibtn" aria-label="پروفایل من" title="پروفایل">' + svg("i-gear") + "</a>" +
        '<button type="button" class="db-ibtn" id="db-logout" aria-label="خروج از حساب" title="خروج">' + svg("i-out") + "</button>" +
      "</div>";
    $("#db-nav").innerHTML = NAV.map(function (n) {
      return '<a href="#' + n.r + '" data-r="' + n.r + '">' + svg(n.i) + "<span>" + n.t + "</span></a>";
    }).join("") +
      (user.isStaff
        ? '<a href="' + App.api.ADMIN_PAGE + '" data-r="admin">' + svg("i-shield") + "<span>مدیریت سایت</span></a>"
        : "");
    $("#db-nav-soon").innerHTML = SOON.map(function (n) {
      return '<a href="#' + n.r + '" data-r="' + n.r + '">' + svg(n.i) + "<span>" + n.t + '</span><em class="db-soon-tag">به‌زودی</em></a>';
    }).join("");
    markNav();
  }
  function markNav() {
    App.$$(".db-nav a").forEach(function (a) {
      if (a.getAttribute("data-r") === current) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
  }

  $("#db-date").textContent = dLong(Date.now());

  /* drawer (≤1024px) */
  var side = $("#db-side"), scrim = $("#db-scrim"), burger = $("#db-burger"), sideOpen = false;
  function setDrawer(open) {
    if (open === sideOpen) return;
    sideOpen = open;
    side.classList.toggle("is-open", open);
    scrim.classList.toggle("is-open", open);
    burger.setAttribute("aria-expanded", open ? "true" : "false");
    App.lockScroll(open);
    if (open) { var f = side.querySelector("a, button"); if (f) f.focus(); }
    else if (document.activeElement && side.contains(document.activeElement)) burger.focus();
  }
  burger.addEventListener("click", function () { setDrawer(true); });
  scrim.addEventListener("click", function () { setDrawer(false); });
  $("#db-side-close").addEventListener("click", function () { setDrawer(false); });
  window.addEventListener("resize", function () { if (sideOpen && window.innerWidth > 1024) setDrawer(false); });

  side.addEventListener("click", function (e) {
    var a = e.target.closest("a[href^='#']");
    if (a) {
      if (a.hash === location.hash || (!location.hash && a.hash === "#home")) { e.preventDefault(); ui.ticket = null; render(); }
      setDrawer(false);
      return;
    }
    if (e.target.closest("#db-logout")) App.auth.logout();
    if (e.target.closest("#db-logout-2")) App.auth.logout();
  });

  /* bell popover */
  var bell = $("#db-bell"), bellPop = $("#db-bell-pop");
  function setBell(open) {
    bellPop.classList.toggle("is-open", open);
    bell.setAttribute("aria-expanded", open ? "true" : "false");
  }
  bell.addEventListener("click", function (e) { e.stopPropagation(); setBell(!bellPop.classList.contains("is-open")); });
  document.addEventListener("click", function (e) {
    if (bellPop.classList.contains("is-open") && !bellPop.contains(e.target)) setBell(false);
  });

  /* theme */
  var themeBtn = $("#db-theme");
  function applyTheme(dark, persist) {
    if (dark) document.documentElement.setAttribute("data-theme", "dark");
    else document.documentElement.removeAttribute("data-theme");
    themeBtn.setAttribute("aria-pressed", dark ? "true" : "false");
    themeBtn.querySelector("use").setAttribute("href", dark ? "#i-sun" : "#i-moon");
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#121214" : "#efefef");
    if (persist) { try { localStorage.setItem("sabz_theme", dark ? "dark" : "light"); } catch (e) { /* ignore */ } }
  }
  applyTheme(document.documentElement.getAttribute("data-theme") === "dark", false);
  themeBtn.addEventListener("click", function () {
    applyTheme(document.documentElement.getAttribute("data-theme") !== "dark", true);
  });

  /* search: GET courses.html?q=… (blocked when empty) */
  $("#db-search").addEventListener("submit", function (e) {
    var q = $("#db-q");
    if (!q.value.trim()) { e.preventDefault(); q.focus(); }
  });

  /* keyboard: Escape closes the top-most layer */
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if (modal) closeModal();
    else if (bellPop.classList.contains("is-open")) { setBell(false); bell.focus(); }
    else if (sideOpen) setDrawer(false);
  });

  /* session ended (logout here or in another tab, or the token was
     revoked server-side) — back to the login page and, after the next
     login, straight back into this panel */
  App.on("auth:change", function (u) {
    if (!u) setTimeout(function () { loginBack(); }, 400);
  });
  window.addEventListener("storage", function (e) {
    if (e.key === "sabz_user" && !e.newValue) location.replace("login.html?next=account.html");
  });

  /* server data arrived (orders / wallet / tickets / Q&A / licenses /
     profile) — refresh the current panel from the updated caches */
  ["orders:change", "wallet:sync", "tickets:sync", "qa:sync", "licenses:sync", "likes:change"].forEach(function (evt) {
    App.on(evt, function () {
      render(true);
    });
  });
  App.on("me:sync", function () {
    user = App.auth.user() || user;
    renderSide();
    render(true);
  });

  /* =====================================================
     MODALS + FORM HELPERS
     ===================================================== */
  var modal = null;
  var modalRoot = $("#db-modal-root");

  function clearErrors(form) {
    App.$$(".db-f.is-err", form).forEach(function (f) { f.classList.remove("is-err"); });
    App.$$(".db-ferr", form).forEach(function (p) { p.textContent = ""; });
  }
  function showErrors(form, errs) {
    var first = null;
    Object.keys(errs).forEach(function (name) {
      var f = form.querySelector('[data-f="' + name + '"]');
      if (!f) return;
      f.classList.add("is-err");
      f.querySelector(".db-ferr").textContent = errs[name];
      if (!first) first = f.querySelector("input, select, textarea");
    });
    if (first) first.focus();
  }
  function readForm(form) {
    var v = {};
    App.$$("[name]", form).forEach(function (el) {
      if (el.type === "checkbox") v[el.name] = el.checked;
      else v[el.name] = typeof el.value === "string" ? el.value.trim() : el.value;
    });
    return v;
  }
  /* clear a field's error as soon as the user edits it */
  document.addEventListener("input", function (e) {
    var f = e.target.closest && e.target.closest(".db-f.is-err");
    if (f) { f.classList.remove("is-err"); f.querySelector(".db-ferr").textContent = ""; }
  });

  function openModal(o) {
    closeModal();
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
    var form = ov.firstChild;
    modal = { ov: ov, form: form, prev: document.activeElement };

    ov.addEventListener("mousedown", function (e) { if (e.target === ov) closeModal(); });
    form.addEventListener("click", function (e) { if (e.target.closest("[data-close]")) closeModal(); });
    form.addEventListener("keydown", function (e) {
      if (e.key !== "Tab") return;
      var items = App.$$("input, select, textarea, button:not([disabled])", form).filter(function (x) { return x.offsetParent !== null; });
      if (!items.length) return;
      var first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!o.onSubmit) { closeModal(); return; } /* display-only modal */
      clearErrors(form);
      var res = o.onSubmit(readForm(form), form);
      if (res === true) closeModal();
      else if (res && typeof res === "object") showErrors(form, res);
    });
    if (o.onOpen) o.onOpen(form);
    var f = form.querySelector("input:not([type=hidden]), select, textarea");
    (f || form.querySelector("button[type=submit]")).focus();
  }
  function closeModal() {
    if (!modal) return;
    var m = modal;
    modal = null;
    m.ov.remove();
    App.lockScroll(false);
    if (m.prev && m.prev.focus && document.contains(m.prev)) m.prev.focus();
  }
  function confirmBox(title, text, submit, onYes) {
    openModal({
      title: title, submit: submit, cancel: "انصراف", danger: true,
      body: '<p class="lead">' + text + "</p>",
      onSubmit: function () { onYes(); return true; }
    });
  }

  /* char counter for textareas inside modals/forms */
  document.addEventListener("input", function (e) {
    var ta = e.target;
    if (ta.tagName !== "TEXTAREA" || !ta.maxLength) return;
    var c = ta.parentNode.querySelector(".db-count");
    if (c) c.textContent = fa(ta.value.length) + " / " + fa(ta.maxLength);
  });
  function counter(max) { return '<div class="db-count">' + fa(0) + " / " + fa(max) + "</div>"; }

  /* =====================================================
     VIEWS
     ===================================================== */
  function head(title, sub, action) {
    return '<div class="db-head"><div><h1 class="db-h1">' + title + "</h1>" + (sub ? '<p class="db-sub">' + sub + "</p>" : "") + "</div>" + (action || "") + "</div>";
  }

  var ILLUS =
    '<svg class="db-illus" viewBox="0 0 300 200" aria-hidden="true" focusable="false">' +
      '<ellipse cx="150" cy="178" rx="104" ry="11" fill="var(--db-soft)"/>' +
      '<circle cx="150" cy="96" r="72" fill="var(--green-soft)"/>' +
      '<rect x="92" y="52" width="116" height="96" rx="14" fill="var(--db-card)" stroke="var(--db-line)" stroke-width="2"/>' +
      '<rect x="106" y="68" width="48" height="8" rx="4" fill="var(--db-line)"/>' +
      '<rect x="106" y="86" width="88" height="7" rx="3.5" fill="var(--db-soft)"/>' +
      '<rect x="106" y="100" width="72" height="7" rx="3.5" fill="var(--db-soft)"/>' +
      '<rect x="106" y="114" width="80" height="7" rx="3.5" fill="var(--db-soft)"/>' +
      '<circle cx="204" cy="140" r="24" fill="var(--green)"/>' +
      '<path d="M193 140.5l7.5 7.5 13.5-15" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="70" cy="64" r="6" fill="none" stroke="var(--green)" stroke-width="2.5"/>' +
      '<circle cx="236" cy="62" r="4" fill="var(--green)" opacity="0.5"/>' +
      '<path d="M58 128h14M65 121v14" stroke="var(--green)" stroke-width="2.5" stroke-linecap="round" opacity="0.6"/>' +
      '<path d="M232 100h10M237 95v10" stroke="var(--db-muted)" stroke-width="2" stroke-linecap="round" opacity="0.5"/>' +
    "</svg>";

  /* ---------- filter chips (the funnel button in section headers) ---------- */
  var FILTERS = {
    orders: [["all", "همه"], ["paid", "خرید دوره"], ["free", "ثبت‌نام رایگان"], ["pending", "در انتظار پرداخت"]],
    wallet: [["all", "همه"], ["buy", "خرید دوره"], ["topup", "شارژ کیف پول"]],
    tickets: [["all", "همه"], ["open", "در انتظار پاسخ"], ["closed", "بسته شده"]],
    qa: [["all", "همه"], ["own", "دوره‌های من"]]
  };
  function fVal(k) { return ui.filters[k] || "all"; }
  function showF(k) { return !!ui.showFilters[k]; }
  function filterBtn(k) {
    return '<button type="button" class="db-ibtn' + (showF(k) ? " is-on" : "") + '" data-act="toggle-filter" data-k="' + k + '" aria-label="فیلتر" title="فیلتر"' + (showF(k) ? ' aria-expanded="true"' : ' aria-expanded="false"') + ">" + svg("i-filter") + "</button>";
  }
  function filterRow(k) {
    if (!FILTERS[k] || !showF(k)) return "";
    var cur = fVal(k);
    return '<div class="db-filters" role="group" aria-label="فیلتر لیست">' +
      FILTERS[k].map(function (c) {
        return '<button type="button" class="db-chip" aria-pressed="' + (cur === c[0]) + '" data-act="filter" data-k="' + k + '" data-v="' + c[0] + '">' + c[1] + "</button>";
      }).join("") + "</div>";
  }

  /* ---------- orders ---------- */
  function orderBadge(o) {
    if (o.status === "pending") return '<span class="db-badge is-wait">در انتظار پرداخت</span>';
    if (o.status === "canceled") return '<span class="db-badge is-off">لغو شده</span>';
    return (o.total > 0)
      ? '<span class="db-badge is-ok">پرداخت شده</span>'
      : '<span class="db-badge is-wait">ثبت‌نام رایگان</span>';
  }
  function payOrder(code) {
    App.api.payInit(code).then(function (res) {
      if (res.ok && res.data.redirect) {
        App.toast("در حال انتقال به درگاه پرداخت…", "info");
        setTimeout(function () { location.href = res.data.redirect; }, 600);
      } else {
        App.toast((res.data && res.data.error) || "ساخت پرداخت ناموفق بود.", "error");
      }
    });
  }
  function viewOrders() {
    var all = App.orders();
    var cur = fVal("orders");
    var list = all.filter(function (o) {
      var paid = (o.status || "paid") === "paid";
      if (cur === "paid") return paid && o.total > 0;
      if (cur === "free") return !o.total;
      if (cur === "pending") return o.status === "pending";
      return true;
    });
    var html = head("سفارش‌های من", "سابقه خریدها و ثبت‌نام‌های شما", filterBtn("orders")) + filterRow("orders");
    if (!all.length) {
      return html + '<section class="db-card db-empty"><div class="db-ico">' + svg("i-box") + "</div><h2>هنوز سفارشی ثبت نکرده‌اید</h2>" +
        "<p>با اولین خرید یا ثبت‌نام در دوره‌های رایگان، سفارش‌ها با کد پیگیری همین‌جا لیست می‌شوند.</p>" +
        '<div class="db-acts"><a href="courses.html" class="db-btn is-primary">مشاهده دوره‌ها</a></div></section>';
    }
    if (!list.length) {
      return html + '<section class="db-card db-empty is-compact"><div class="db-ico">' + svg("i-filter") + "</div><h2>سفارشی با این فیلتر نیست</h2>" +
        "<p>فیلتر را روی «همه» بگذارید تا همه سفارش‌ها را ببینید.</p></section>";
    }
    return html + '<section class="db-card"><div class="db-tw"><table class="db-table"><thead><tr><th>کد سفارش</th><th>دوره‌ها</th><th>تاریخ</th><th>مبلغ</th><th>وضعیت</th></tr></thead><tbody>' +
      list.map(function (o) {
        var items = o.items || [];
        var first = items[0] ? esc(items[0].title) : "—";
        var more = items.length > 1 ? " و " + fa(items.length - 1) + " دوره دیگر" : "";
        var pending = o.status === "pending";
        var payNow = (pending && App.api && App.api.hintOnline())
          ? '<button type="button" class="db-btn is-primary" style="padding:4px 12px;font-size:.8rem" data-act="pay-order" data-id="' + esc(o.code) + '">ادامه پرداخت</button>'
          : "";
        var cancelBtn = pending
          ? '<button type="button" class="db-btn is-ghost" style="padding:4px 12px;font-size:.8rem" data-act="cancel-order" data-id="' + esc(o.code) + '">لغو</button>'
          : "";
        var acts = (payNow || cancelBtn)
          ? '<div style="margin-top:6px;display:flex;gap:6px;justify-content:center;flex-wrap:wrap">' + payNow + cancelBtn + "</div>"
          : "";
        return '<tr data-id="' + esc(o.code) + '">' +
          '<td data-label="کد سفارش" class="num" dir="ltr">' + esc(o.code) + "</td>" +
          '<td data-label="دوره‌ها" class="desc">' + first + more + "</td>" +
          '<td data-label="تاریخ">' + dShort(o.at) + "</td>" +
          '<td data-label="مبلغ" class="amt">' + (o.total ? money(o.total) + "<small>تومان</small>" : "رایگان") + "</td>" +
          '<td data-label="وضعیت">' + orderBadge(o) + acts + "</td></tr>";
      }).join("") + "</tbody></table></div></section>";
  }

  function cancelOrder(code) {
    confirmBox("لغو سفارش", "سفارش <b dir=\"ltr\">" + esc(code) + "</b> و پرداخت بازِ آن لغو می‌شود؛ دوره‌ها دوباره قابل خرید هستند. مطمئنید؟",
      "بله، لغو شود", function () {
        if (App.api && App.api.online()) {
          App.api.orderCancel(code).then(function (res) {
            if (res.ok) { App.toast("سفارش لغو شد.", "info"); render(true); }
            else App.toast((res.data && res.data.error) || "لغو سفارش ناموفق بود.", "error");
          });
          return;
        }
        /* offline demo: flip the local copy */
        var list = App.orders().map(function (o) {
          if (o.code === code) o.status = "canceled";
          return o;
        });
        App.store.set("sabz_orders", list);
        App.emit("orders:change");
        App.toast("سفارش لغو شد.", "info");
        render(true);
      });
  }

  function orderDetail(o) {
    var online = App.api && App.api.online();
    var pending = o.status === "pending";
    var rows = (o.items || []).map(function (it) {
      return '<div class="db-ord-i">' +
        '<img src="' + coverOf(courseOf(it)) + '" alt="" width="72" height="40" loading="lazy">' +
        '<div class="t"><b>' + esc(it.title) + "</b><span>" + esc(it.teacher || "") + "</span></div>" +
        '<div class="p">' + (it.priceNum ? money(it.priceNum) + "<small>تومان</small>" : "رایگان") + "</div></div>";
    }).join("");
    var afterDiscount = Math.max(0, (o.total || 0));
    var sub = (o.items || []).reduce(function (s, it) { return s + (+it.priceNum || 0); }, 0);
    openModal({
      title: "جزئیات سفارش", submit: null, cancel: "بستن", wide: true,
      body:
        '<div class="db-kv">' +
          '<div><span>کد سفارش</span><b dir="ltr">' + esc(o.code) + "</b></div>" +
          '<div><span>تاریخ ثبت</span><b>' + dFull(o.at) + "</b></div>" +
          '<div><span>وضعیت</span><b>' + orderBadge(o) + "</b></div>" +
        "</div>" +
        '<div class="db-ord-list">' + rows + "</div>" +
        '<div class="db-ord-sum">' +
          (o.discount ? '<div><span>تخفیف</span><b class="is-ok">' + money(o.discount) + "<small>تومان</small></b></div>" : "") +
          '<div><span>' + (o.discount ? "پرداخت نهایی" : "مبلغ سفارش") + "</span><b>" + money(afterDiscount) + "<small>تومان</small></b></div>" +
          (sub !== afterDiscount && o.discount ? '<div><span>جمع دوره‌ها</span><b>' + money(sub) + "<small>تومان</small></b></div>" : "") +
        "</div>" +
        (pending && online
          ? '<div class="db-note">' + svg("i-info") + "<span>پرداخت این سفارش کامل نشده؛ با «ادامه پرداخت» به درگاه می‌روید یا سفارش را لغو کنید.</span></div>"
          : (!online ? '<div class="db-note">' + svg("i-info") + "<span>این سفارش نسخه نمایشی است و پرداخت واقعی انجام نشده است.</span></div>" : "")) +
        (pending ? '<div class="db-acts" style="justify-content:center;margin-top:12px">' +
          (online ? '<button type="button" class="db-btn is-primary" id="od-pay">ادامه پرداخت</button>' : "") +
          '<button type="button" class="db-btn is-ghost" id="od-cancel">لغو سفارش</button></div>' : ""),
      onOpen: function () {
        var payBtn = document.getElementById("od-pay");
        var cancelBtn = document.getElementById("od-cancel");
        if (payBtn) payBtn.addEventListener("click", function () { closeModal(); payOrder(o.code); });
        if (cancelBtn) cancelBtn.addEventListener("click", function () { closeModal(); cancelOrder(o.code); });
      },
      onSubmit: function () { return true; }
    });
  }

  /* ---------- licenses ---------- */
  function hashId(s) {
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return h;
  }
  function licensesList() {
    var cached = get("sabz_lic", null);
    if (Array.isArray(cached)) return cached; /* server-synced (or last synced) */
    /* offline demo: derive one stable license per owned paid course */
    var lics = [];
    App.orders().forEach(function (o) {
      if (o.status === "pending" || o.status === "canceled") return;
      (o.items || []).forEach(function (it) {
        if (!it.priceNum) return;
        if (lics.some(function (l) { return l.course === it.id; })) return;
        lics.push({
          id: "LIC-" + (10000 + hashId(UID + "|" + it.id) % 89999),
          course: it.id, title: it.title, cover: it.cover || "",
          status: "active", at: o.at || Date.now()
        });
      });
    });
    return lics;
  }
  function viewLicenses() {
    var lics = licensesList();
    var html = head("لایسنس‌های من", "کلید لایسنس دوره‌هایی که به‌صورت نقدی خریده‌اید");
    if (!lics.length) {
      return html + '<section class="db-card db-empty"><div class="db-ico">' + svg("i-shield") + "</div><h2>هنوز لایسنسی ندارید</h2>" +
        "<p>پس از خرید هر دوره نقدی، یک کد لایسنس اختصاصی برای فعال‌سازی پشتیبانی و گواهینامه پایان دوره صادر می‌شود.</p>" +
        '<div class="db-acts"><a href="courses.html" class="db-btn is-primary">مشاهده دوره‌ها</a></div></section>';
    }
    return html + '<section class="db-card"><div class="db-tw"><table class="db-table"><thead><tr><th>کد لایسنس</th><th>دوره</th><th>تاریخ صدور</th><th>وضعیت</th><th></th></tr></thead><tbody>' +
      lics.map(function (l) {
        var c = l.course ? D.findCourse(l.course) : null;
        return "<tr>" +
          '<td data-label="کد لایسنس" class="num" dir="ltr">' + esc(l.id) + "</td>" +
          '<td data-label="دوره" class="desc">' + (c ? '<a class="db-link" href="course.html?id=' + encodeURIComponent(c.id) + '">' + esc(l.title) + "</a>" : esc(l.title)) + "</td>" +
          '<td data-label="تاریخ صدور">' + dShort(l.at) + "</td>" +
          '<td data-label="وضعیت"><span class="db-badge is-ok">فعال</span></td>' +
          '<td data-label="عملیات"><button type="button" class="db-btn is-ghost is-sm" data-act="lic-view" data-id="' + esc(l.id) + '">' + svg("i-eye") + "مشاهده</button></td></tr>";
      }).join("") + "</tbody></table></div>" +
      '<div class="db-note">' + svg("i-info") + "<span>لایسنس‌ها به‌صورت خودکار پس از خرید صادر می‌شوند؛ کد را نزد خود نگه دارید — برای دریافت گواهینامه و پشتیبانی دوره لازم می‌شود.</span></div>" +
      "</section>";
  }

  function licenseCard(l) {
    var c = l.course ? D.findCourse(l.course) : null;
    openModal({
      title: "لایسنس دوره", submit: null, cancel: "بستن", wide: true,
      body:
        '<div class="db-lic">' +
          '<div class="db-lic-top"><img src="assets/img/logo.webp" alt="سبزلرن" width="86" height="32" loading="lazy"><span>گواهینامه و لایسنس اختصاصی</span></div>' +
          '<h3 class="db-lic-course">' + esc(l.title) + "</h3>" +
          '<div class="db-lic-grid">' +
            '<div><span>دارنده لایسنس</span><b>' + esc(user.name) + "</b></div>" +
            '<div><span>شماره تماس / ایمیل</span><b>' + esc(contactLine()) + "</b></div>" +
            '<div><span>تاریخ صدور</span><b>' + dShort(l.at) + "</b></div>" +
            '<div><span>وضعیت</span><b><span class="db-badge is-ok">فعال</span></b></div>' +
          "</div>" +
          '<div class="db-lic-code"><span>کد لایسنس</span><b dir="ltr">' + esc(l.id) + "</b>" +
            '<button type="button" class="db-btn is-ghost is-sm" data-act="copy" data-copy="' + esc(l.id) + '">' + svg("i-copy") + "کپی کد</button></div>" +
          '<p class="db-lic-foot">این لایسنس برای فعال‌سازی پشتیبانی و دریافت گواهینامه پایان دوره «' + esc(l.title) + "» صادر شده است.</p>" +
          (c ? '<a class="db-btn is-primary is-sm" href="course.html?id=' + encodeURIComponent(c.id) + '">رفتن به دوره</a>' : "") +
        "</div>",
      onSubmit: function () { return true; }
    });
  }


  function viewHome() {
    var owned = App.ownedCourses();
    var tks = get("sabz_tk", []);
    var qas = get("sabz_qa", []);
    var favs = favIds();

    if (!owned.length && !tks.length && !qas.length && !favs.length) {
      return '<section class="db-card db-empty is-tall">' + ILLUS +
        "<h2>فعلاً اینجا خریدی نیست!</h2>" +
        "<p>همین حالا می‌تونی اولین قدمت رو برداری.<br>اگه مطمئن نیستی از کجا شروع کنی، این لینک‌ها کمک می‌کنن.</p>" +
        '<div class="db-acts"><a href="courses.html" class="db-btn is-primary">شروع یادگیری با دوره‌ها</a>' +
        '<a href="courses.html?free=1" class="db-btn is-ghost">مشاهده شروع برنامه آموزشی</a></div></section>';
    }

    var openTk = tks.filter(function (t) { return t.status === "open"; }).length;
    function stat(href, icon, num, label, act) {
      return '<a href="' + href + '" class="db-stat"' + (act ? ' data-act="' + act + '"' : "") + '><span class="db-stat-ic">' + svg(icon) + "</span><div><b>" + fa(num) + '</b><span class="t">' + label + "</span></div></a>";
    }
    var html =
      '<section class="db-card db-hello">' + avatar() +
        '<div><h1 class="db-h1">سلام ' + esc(user.name) + "، خوش آمدی!</h1>" +
        '<p class="db-sub">امروز ' + esc(dLong(Date.now())) + " است؛ آماده‌ای ادامه بدهی؟</p></div></section>" +
      '<div class="db-stats">' +
        stat("#courses", "i-d-bolt", owned.length, "دوره من") +
        stat("#courses", "i-heart", favs.length, "علاقه‌مندی", "goto-fav") +
        stat("#tickets", "i-d-mail", openTk, "تیکت باز") +
        stat("#qa", "i-d-qa", qas.length, "سوال من") +
      "</div>";

    html += '<div class="db-head" style="margin-top:24px"><h2 class="db-h2">' + (owned.length ? "دوره‌های من" : "دوره‌ها") + "</h2>" +
      (owned.length ? '<a href="#courses" class="db-btn is-ghost is-sm">مشاهده همه</a>' : "") + "</div>";
    if (owned.length) {
      html += '<div class="db-grid">' + owned.slice(0, 3).map(function (it) { return courseCard(courseOf(it), false); }).join("") + "</div>";
    } else {
      html += '<section class="db-card db-empty is-compact"><div class="db-ico">' + svg("i-book") + "</div><h2>هنوز دوره‌ای ندارید</h2>" +
        "<p>بعد از خرید یا ثبت‌نام در دوره‌های رایگان، دوره‌ها همین‌جا نمایش داده می‌شوند.</p>" +
        '<div class="db-acts"><a href="courses.html" class="db-btn is-primary">مشاهده دوره‌ها</a></div></section>';
    }
    return html;
  }

  /* ---------- courses ---------- */
  function courseCard(c, fav) {
    var url = "course.html?id=" + encodeURIComponent(c.id);
    return '<article class="db-course">' +
      '<a class="db-course-img" href="' + url + '" tabindex="-1" aria-hidden="true"><img src="' + coverOf(c) + '" alt="" width="320" height="180" loading="lazy"></a>' +
      '<h3><a href="' + url + '">' + esc(c.title) + "</a></h3>" +
      '<p class="meta">' + svg("i-user") + "<span>" + esc(c.teacher || "") + "</span></p>" +
      '<div class="db-acts"><a href="' + url + '" class="db-btn is-primary is-sm">مشاهده دوره</a>' +
      (fav ? '<button type="button" class="db-btn is-ghost is-sm" data-act="unfav" data-id="' + esc(c.id) + '" aria-label="حذف از علاقه‌مندی‌ها">' + svg("i-heart-f") + "</button>" : "") +
      "</div></article>";
  }
  function viewCourses() {
    var owned = App.ownedCourses();
    var favs = favIds();
    var html = head("دوره‌های من", "دوره‌های خریداری‌شده و علاقه‌مندی‌هایت") +
      '<div class="db-tabs" role="tablist" aria-label="دسته‌بندی دوره‌ها">' +
        '<button type="button" role="tab" data-act="tab" data-tab="mine" aria-selected="' + (ui.tab === "mine") + '">خریداری‌شده (' + fa(owned.length) + ")</button>" +
        '<button type="button" role="tab" data-act="tab" data-tab="fav" aria-selected="' + (ui.tab === "fav") + '">علاقه‌مندی‌ها (' + fa(favs.length) + ")</button>" +
      "</div>";
    if (ui.tab === "mine") {
      if (!owned.length) {
        html += '<section class="db-card db-empty"><div class="db-ico">' + svg("i-book") + "</div><h2>هنوز دوره‌ای ندارید</h2>" +
          "<p>بعد از خرید، دوره‌ها به‌طور خودکار همین‌جا نمایش داده می‌شوند.</p>" +
          '<div class="db-acts"><a href="courses.html" class="db-btn is-primary">مشاهده دوره‌ها</a></div></section>';
      } else {
        html += '<div class="db-grid">' + owned.map(function (it) { return courseCard(courseOf(it), false); }).join("") + "</div>";
      }
    } else if (!favs.length) {
      html += '<section class="db-card db-empty"><div class="db-ico">' + svg("i-heart") + "</div><h2>هنوز دوره‌ای را نپسندیده‌اید</h2>" +
        "<p>در صفحه هر دوره با زدن قلب، آن را به علاقه‌مندی‌ها اضافه کنید.</p>" +
        '<div class="db-acts"><a href="courses.html" class="db-btn is-primary">مشاهده دوره‌ها</a></div></section>';
    } else {
      html += '<div class="db-grid">' + favs.map(function (id) { return courseCard(D.findCourse(id), true); }).join("") + "</div>";
    }
    return html;
  }

  /* ---------- specials (featured paid courses — live catalog data) ---------- */
  function viewSpecials() {
    var all = D.courses || [];
    var featured = all.filter(function (c) { return !c.free && c.status !== "soon"; })
      .sort(function (a, b) { return (b.rateNum || 0) - (a.rateNum || 0) || (b.studentsNum || 0) - (a.studentsNum || 0); })
      .slice(0, 9);
    var owned = App.ownedCourses().length;
    var html = head("دوره‌های ویژه", "منتخب پرامتیازترین دوره‌های حضوری و آنلاین سبزلرن");
    if (!featured.length) {
      html += '<section class="db-card db-empty"><div class="db-ico">' + svg("i-d-cube") + "</div><h2>هنوز دوره‌ای ثبت نشده</h2>" +
        "<p>بعد از اضافه‌شدن دوره‌های ویژه در پنل مدیریت، همین‌جا نمایش داده می‌شوند.</p>" +
        '<div class="db-acts"><a href="courses.html" class="db-btn is-primary">مشاهده همه‌ی دوره‌ها</a></div></section>';
    } else {
      html += '<div class="db-grid">' + featured.map(function (c) { return courseCard(c, favIds().indexOf(c.id) > -1); }).join("") + "</div>" +
        '<section class="db-card db-empty" style="margin-top:24px"><p>به دنبال چیز دیگری هستید؟ در صفحه دوره‌ها فیلترهای دسته، سطح و قیمت را ببینید.</p>' +
        '<div class="db-acts"><a href="courses.html" class="db-btn is-ghost">' + svg("i-book") + "همه‌ی دوره‌ها</a>" +
        (owned ? '<a href="#courses" class="db-btn is-ghost">دوره‌های من (' + fa(owned) + ")</a>" : "") + "</div></section>";
    }
    return html;
  }

  /* ---------- wallet & transactions ---------- */
  function allTx() {
    var tx = App.orders().map(function (o) {
      var items = o.items || [];
      var first = items[0] ? esc(items[0].title) : "";
      var more = items.length > 1 ? " و " + fa(items.length - 1) + " دوره دیگر" : "";
      var st = "ok", desc;
      if (o.status === "pending") { st = "wait"; desc = "سفارش در انتظار پرداخت «" + first + "»" + more; }
      else if (o.status === "canceled") { st = "bad"; desc = "سفارش لغو شده «" + first + "»" + more; }
      else desc = (o.total ? "خرید دوره «" : "ثبت‌نام در دوره رایگان «") + first + "»" + more;
      return { id: o.code || "—", at: o.at || 0, amount: o.total || 0, status: st, cat: "buy", desc: desc };
    });
    get("sabz_tx", []).forEach(function (t) {
      var kind = t.kind || "topup";
      tx.push({ id: t.id, at: t.at, amount: t.amount, status: "ok", cat: "topup",
                desc: kind === "adjust" ? "تعدیل کیف پول توسط پشتیبانی" : "شارژ کیف پول" });
    });
    return tx.sort(function (a, b) { return b.at - a.at; });
  }
  var TX_STATUS = { ok: ["is-ok", "موفق"], wait: ["is-wait", "در انتظار"], bad: ["is-bad", "ناموفق"] };

  function viewWallet() {
    var bal = +get("sabz_wallet", 0) || 0;
    var notify = !!get("sabz_notify", {}).pro;
    var cur = fVal("wallet");
    var tx = allTx().filter(function (t) {
      if (cur === "topup") return t.cat === "topup";
      if (cur === "buy") return t.cat !== "topup";
      return true;
    });

    var html = head("اشتراک و تراکنش‌ها", "کیف پول، اشتراک و سابقه پرداخت‌های شما") +
      '<div class="db-row">' +
        '<section class="db-card db-wallet" aria-label="کیف پول">' +
          '<div class="db-wallet-top">' + svg("i-wallet") + "کیف پول شما</div>" +
          '<div class="db-wallet-amt">' + money(bal) + "<small>تومان</small></div>" +
          '<button type="button" class="db-btn is-sm" data-act="topup">' + svg("i-plus") + "افزایش موجودی</button>" +
          '<div id="db-wallet-pending"></div>' +
        "</section>" +
        '<section class="db-card db-pro" aria-label="اشتراک سبزلرن پرو">' +
          '<div><div class="db-pro-top"><span class="db-ico-s">' + svg("i-star-f") + '</span><h2>اشتراک سبزلرن پرو</h2><span class="db-soon-pill">به‌زودی</span></div>' +
          "<p>دسترسی به همه دوره‌ها با یک اشتراک. به‌محض فعال شدن، از همین‌جا می‌توانید اشتراک خود را تهیه کنید.</p></div>" +
          '<button type="button" class="db-btn is-dark is-sm" data-act="notify" data-k="pro" style="align-self:flex-start"' + (notify ? " disabled" : "") + ">" +
            (notify ? svg("i-check") + "خبرتان می‌کنیم" : svg("i-bell") + "وقتی آماده شد خبرم کن") + "</button>" +
        "</section>" +
      "</div>" +
      '<section class="db-card"><div class="db-head" style="margin-bottom:8px"><h2 class="db-h2">لیست تراکنش‌های من</h2>' + filterBtn("wallet") + "</div>" + filterRow("wallet");

    if (!tx.length) {
      html += '<div class="db-empty is-compact"><div class="db-ico">' + svg("i-card") + "</div><h2>تراکنشی ثبت نشده</h2>" +
        "<p>بعد از اولین خرید یا شارژ کیف پول، سابقه پرداخت‌ها همین‌جا نمایش داده می‌شود.</p></div>";
    } else {
      html += '<div class="db-tw"><table class="db-table"><thead><tr><th>شناسه</th><th>شرح تراکنش</th><th>تاریخ</th><th>مبلغ</th><th>وضعیت</th></tr></thead><tbody>' +
        tx.map(function (t) {
          var st = TX_STATUS[t.status] || TX_STATUS.ok;
          return "<tr>" +
            '<td data-label="شناسه" class="num">' + esc(t.id) + "</td>" +
            '<td data-label="شرح تراکنش" class="desc">' + t.desc + "</td>" +
            '<td data-label="تاریخ">' + dShort(t.at) + "</td>" +
            '<td data-label="مبلغ" class="amt">' + (t.amount ? money(t.amount) + "<small>تومان</small>" : "رایگان") + "</td>" +
            '<td data-label="وضعیت"><span class="db-badge ' + st[0] + '">' + st[1] + "</span></td></tr>";
        }).join("") + "</tbody></table></div>";
    }
    /* an unfinished wallet recharge (user left the gateway) → offer resume */
    if (App.api && App.api.online()) {
      setTimeout(function () {
        App.api.payments().then(function (res) {
          var box = document.getElementById("db-wallet-pending");
          if (!box || !res.ok) return;
          var pend = (res.data.payments || []).filter(function (p) {
            return !p.order && p.status === "pending";
          })[0];
          if (!pend) return;
          box.innerHTML = '<div class="db-note" style="margin-top:10px">' + svg("i-info") +
            '<span>یک شارژ در انتظار پرداخت دارید (' + money(pend.amount) + " تومان).</span>" +
            '<div class="db-acts" style="margin-top:8px">' +
            '<button type="button" class="db-btn is-primary is-sm" data-act="pay-resume" data-id="' + esc(pend.code) + '">ادامه پرداخت</button>' +
            '<button type="button" class="db-btn is-ghost is-sm" data-act="pay-abort" data-id="' + esc(pend.code) + '">لغو</button></div></div>';
        });
      }, 0);
    }
    return html + "</section>";
  }

  function topupModal() {
    var presets = [50000, 100000, 200000, 500000];
    var online = App.api && App.api.online();
    openModal({
      title: "افزایش موجودی کیف پول", submit: online ? "پرداخت در درگاه" : "تایید و شارژ",
      body:
        '<p class="lead">' + (online
          ? "پس از تایید، به درگاه پرداخت (سندباکس) منتقل می‌شوید؛ موجودی کیف پول فقط بعد از تایید پرداخت شارژ می‌شود."
          : "نسخه نمایشی است و پرداخت واقعی انجام نمی‌شود؛ مبلغ فقط روی همین مرورگر ثبت می‌شود.") + "</p>" +
        '<div class="db-chips" role="group" aria-label="مبلغ‌های پیشنهادی">' +
          presets.map(function (p) { return '<button type="button" class="db-chip" aria-pressed="false" data-amt="' + p + '">' + money(p) + " تومان</button>"; }).join("") +
        "</div>" +
        fld("tamount", "مبلغ دلخواه <small>(تومان)</small>", '<input class="db-in" id="f-tamount" name="tamount" type="text" inputmode="numeric" autocomplete="off" placeholder="مثلاً ۱۵۰٬۰۰۰" maxlength="11">'),
      onOpen: function (form) {
        var input = form.querySelector("#f-tamount");
        form.addEventListener("click", function (e) {
          var chip = e.target.closest(".db-chip");
          if (!chip) return;
          App.$$(".db-chip", form).forEach(function (c) { c.setAttribute("aria-pressed", c === chip ? "true" : "false"); });
          input.value = money(+chip.getAttribute("data-amt"));
          clearErrors(form);
        });
        input.addEventListener("input", function () {
          App.$$(".db-chip", form).forEach(function (c) { c.setAttribute("aria-pressed", "false"); });
        });
      },
      onSubmit: function (v) {
        var n = parseInt(App.enNum(v.tamount).replace(/[^\d]/g, ""), 10);
        if (!n || n < 10000) return { tamount: "حداقل مبلغ شارژ ۱۰٬۰۰۰ تومان است." };
        if (n > 50000000) return { tamount: "حداکثر مبلغ هر شارژ ۵۰٬۰۰۰٬۰۰۰ تومان است." };
        if (online) {
          /* gateway flow: the balance is credited only after the verified callback */
          App.api.topup(n).then(function (res) {
            if (res.ok && res.data.redirect) {
              App.toast("در حال انتقال به درگاه پرداخت…", "info");
              setTimeout(function () { location.href = res.data.redirect; }, 600);
            } else {
              App.toast((res.data && res.data.error) || "شروع پرداخت ناموفق بود.", "error");
            }
          });
          return null; /* keep the modal open until the server answers */
        }
        var list = get("sabz_tx", []);
        list.unshift({ id: uniqueId("WL-", list), at: Date.now(), amount: n, kind: "topup" });
        put("sabz_tx", list);
        put("sabz_wallet", (+get("sabz_wallet", 0) || 0) + n);
        App.toast("کیف پول با موفقیت شارژ شد ✓", "success");
        render(true);
        return true;
      }
    });
  }

  /* ---------- tickets ---------- */
  function ticketStatus(t) {
    return t.status === "open"
      ? '<span class="db-badge is-wait">در انتظار پاسخ</span>'
      : '<span class="db-badge is-off">بسته شده</span>';
  }
  function courseOptions(cur, withEmpty) {
    var owned = App.ownedCourses().map(function (o) { return o.id; });
    var all = D.courses || [];
    var mine = all.filter(function (c) { return owned.indexOf(c.id) > -1; });
    var rest = all.filter(function (c) { return owned.indexOf(c.id) === -1; });
    var h = withEmpty ? opt("", "— انتخاب نشده —", cur) : "";
    if (mine.length) h += '<optgroup label="دوره‌های من">' + mine.map(function (c) { return opt(c.id, c.title, cur); }).join("") + "</optgroup>";
    h += '<optgroup label="سایر دوره‌ها">' + rest.map(function (c) { return opt(c.id, c.title, cur); }).join("") + "</optgroup>";
    return h;
  }

  function viewTickets() {
    var cur = fVal("tickets");
    var tks = get("sabz_tk", []).filter(function (t) {
      if (cur === "open") return t.status === "open";
      if (cur === "closed") return t.status !== "open";
      return true;
    });
    if (ui.ticket) {
      var t = get("sabz_tk", []).filter(function (x) { return x.id === ui.ticket; })[0];
      if (t) return ticketDetail(t);
      ui.ticket = null;
    }
    var html = head("تیکت های من", "ارتباط مستقیم با تیم پشتیبانی سبزلرن",
      filterBtn("tickets") +
      '<button type="button" class="db-btn is-primary" data-act="new-ticket">' + svg("i-plus") + "ایجاد تیکت جدید</button>") + filterRow("tickets");
    if (!tks.length) {
      return html + '<section class="db-card db-empty"><div class="db-ico">' + svg("i-d-mail") + "</div><h2>هنوز تیکتی ثبت نکرده‌اید</h2>" +
        "<p>برای هر سوال یا مشکلی در مورد دوره‌ها، پرداخت‌ها و حساب کاربری، یک تیکت جدید بسازید.</p>" +
        '<div class="db-acts"><button type="button" class="db-btn is-primary" data-act="new-ticket">' + svg("i-plus") + "ایجاد تیکت جدید</button></div></section>";
    }
    return html + '<section class="db-card"><div class="db-tw"><table class="db-table"><thead><tr><th>شناسه</th><th>موضوع</th><th>دپارتمان</th><th>آخرین بروزرسانی</th><th>وضعیت</th></tr></thead><tbody>' +
      tks.map(function (t) {
        var last = t.messages && t.messages.length ? t.messages[t.messages.length - 1].at : t.at;
        return '<tr class="is-click" data-id="' + esc(t.id) + '">' +
          '<td data-label="شناسه" class="num">' + esc(t.id) + "</td>" +
          '<td data-label="موضوع" class="desc"><button type="button" class="db-link" data-act="open-ticket" data-id="' + esc(t.id) + '">' + esc(t.subject) + "</button></td>" +
          '<td data-label="دپارتمان">' + labelOf(DEPTS, t.dept) + "</td>" +
          '<td data-label="آخرین بروزرسانی">' + dShort(last) + "</td>" +
          '<td data-label="وضعیت">' + ticketStatus(t) + "</td></tr>";
      }).join("") + "</tbody></table></div></section>";
  }

  function ticketDetail(t) {
    var course = t.course ? courseOf({ id: t.course }) : null;
    var open = t.status === "open";
    var html =
      '<button type="button" class="db-back-btn" data-act="tk-back">' + svg("i-arrow-r") + "بازگشت به تیکت‌ها</button>" +
      '<section class="db-card">' +
        '<div class="db-head" style="margin-bottom:0"><div><h1 class="db-h1">' + esc(t.subject) + "</h1>" +
          '<div class="db-tk-meta"><span>شناسه: <b dir="ltr">' + esc(t.id) + "</b></span><span>دپارتمان: <b>" + labelOf(DEPTS, t.dept) + "</b></span>" +
          "<span>اولویت: <b>" + labelOf(PRIOS, t.prio) + "</b></span>" +
          (course && course.title ? "<span>دوره: <b>" + esc(course.title) + "</b></span>" : "") + "</div></div>" + ticketStatus(t) + "</div>" +
        '<div class="db-thread">' +
          (t.messages || []).map(function (m) {
            return '<div class="db-msg">' + avatar() +
              '<div class="db-msg-b"><div class="db-msg-h"><b>' + esc(user.name) + "</b><span>" + dFull(m.at) + "</span></div>" +
              '<p class="db-msg-t">' + esc(m.text) + "</p></div></div>";
          }).join("") +
        "</div>" +
        '<div class="db-note">' + svg("i-info") + "<span>این نسخه نمایشی است؛ پیام‌ها فقط روی همین مرورگر ذخیره می‌شوند و پاسخی از سمت پشتیبانی دریافت نمی‌شود.</span></div>";
    if (open) {
      html += '<form data-form="tk-reply" style="margin-top:18px" novalidate>' +
        fld("rtext", "پیام جدید", '<textarea class="db-ta" id="f-rtext" name="rtext" maxlength="1500" placeholder="پیام خود را بنویسید..."></textarea>', counter(1500)) +
        '<div style="display:flex;flex-wrap:wrap;gap:10px"><button type="submit" class="db-btn is-primary">ارسال پیام</button>' +
        '<button type="button" class="db-btn is-ghost" data-act="tk-close" data-id="' + esc(t.id) + '">بستن تیکت</button>' +
        '<button type="button" class="db-btn is-ghost" data-act="tk-del" data-id="' + esc(t.id) + '" style="margin-right:auto">' + svg("i-trash") + "حذف</button></div></form>";
    } else {
      html += '<div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:18px"><button type="button" class="db-btn is-primary" data-act="tk-reopen" data-id="' + esc(t.id) + '">باز کردن دوباره تیکت</button>' +
        '<button type="button" class="db-btn is-ghost" data-act="tk-del" data-id="' + esc(t.id) + '">' + svg("i-trash") + "حذف تیکت</button></div>";
    }
    return html + "</section>";
  }

  function newTicketModal() {
    openModal({
      title: "ایجاد تیکت جدید", submit: "ثبت تیکت",
      body:
        '<div class="db-two">' +
          fld("tdept", "دپارتمان", '<select class="db-sel" id="f-tdept" name="tdept">' + DEPTS.map(function (d) { return opt(d[0], d[1], "tech"); }).join("") + "</select>") +
          fld("tprio", "اولویت", '<select class="db-sel" id="f-tprio" name="tprio">' + PRIOS.map(function (d) { return opt(d[0], d[1], "mid"); }).join("") + "</select>") +
        "</div>" +
        fld("tcourse", "مربوط به دوره <small>(اختیاری)</small>", '<select class="db-sel" id="f-tcourse" name="tcourse">' + courseOptions("", true) + "</select>") +
        fld("tsubject", "موضوع", '<input class="db-in" id="f-tsubject" name="tsubject" type="text" maxlength="80" placeholder="عنوان کوتاه مشکل یا سوال شما" autocomplete="off">') +
        fld("tmsg", "متن پیام", '<textarea class="db-ta" id="f-tmsg" name="tmsg" maxlength="1500" placeholder="توضیح کامل‌تر هرچه بهتر؛ سریع‌تر به نتیجه می‌رسیم."></textarea>', counter(1500)),
      onSubmit: function (v, form) {
        var errs = {};
        if (v.tsubject.length < 5) errs.tsubject = "موضوع حداقل باید ۵ کاراکتر باشد.";
        if (v.tmsg.length < 10) errs.tmsg = "متن پیام حداقل باید ۱۰ کاراکتر باشد.";
        if (Object.keys(errs).length) return errs;
        if (App.api && App.api.online()) {
          App.api.newTicket(v).then(function (res) {
            if (res.ok) {
              closeModal();
              App.toast("تیکت شما ثبت شد ✓", "success");
              ui.ticket = null;
              if (current !== "tickets") location.hash = "#tickets"; else render(true);
            } else if (res.data && res.data.errors) {
              showErrors(form, res.data.errors);
            } else App.toast((res.data && res.data.error) || "ثبت تیکت ناموفق بود.", "error");
          });
          return null; /* wait for the server */
        }
        var list = get("sabz_tk", []);
        var now = Date.now();
        list.unshift({
          id: uniqueId("TK-", list), subject: v.tsubject, dept: v.tdept, prio: v.tprio, course: v.tcourse || "",
          status: "open", at: now, messages: [{ at: now, text: v.tmsg }]
        });
        if (!put("sabz_tk", list)) return true;
        App.toast("تیکت شما ثبت شد ✓", "success");
        ui.ticket = null;
        if (current !== "tickets") location.hash = "#tickets"; else render(true);
        return true;
      }
    });
  }

  function updateTicket(id, fn) {
    var list = get("sabz_tk", []);
    list.forEach(function (t) { if (t.id === id) fn(t); });
    put("sabz_tk", list);
  }

  /* ---------- questions ---------- */
  function viewQA() {
    var cur = fVal("qa");
    var owned = {};
    if (cur === "own") App.ownedCourses().forEach(function (it) { owned[it.id] = 1; });
    var qas = get("sabz_qa", []).filter(function (q) {
      return cur !== "own" || owned[q.course];
    });
    var html = head("سوالات من", "سوالاتی که زیر دوره‌ها از مدرس‌ها پرسیده‌اید",
      filterBtn("qa") +
      '<button type="button" class="db-btn is-primary" data-act="new-qa">' + svg("i-plus") + "پرسیدن سوال جدید</button>") + filterRow("qa");
    if (!qas.length) {
      return html + '<section class="db-card db-empty"><div class="db-ico">' + svg("i-d-qa") + "</div><h2>هنوز سوالی نپرسیده‌اید</h2>" +
        "<p>اگر در حین یادگیری به مشکلی خوردید، سوال خود را بپرسید تا در کنار دوره ثبت شود.</p>" +
        '<div class="db-acts"><button type="button" class="db-btn is-primary" data-act="new-qa">' + svg("i-plus") + "پرسیدن سوال جدید</button></div></section>";
    }
    return html + '<section class="db-card"><div class="db-qa">' + qas.map(function (q) {
      var c = q.course ? D.findCourse(q.course) : null;
      return '<article class="db-qa-i"><span class="db-qa-ic">' + svg("i-d-qa") + "</span>" +
        '<div class="db-qa-b"><h3>' + esc(q.title) + "</h3><p>" + esc(q.text) + "</p>" +
        '<div class="db-qa-f"><span class="db-badge is-wait">در انتظار پاسخ</span>' +
          (c ? '<a href="course.html?id=' + encodeURIComponent(c.id) + '">' + esc(c.title) + "</a>" : "") +
          "<span>" + dShort(q.at) + "</span></div></div>" +
        '<button type="button" class="db-qa-del" data-act="qa-del" data-id="' + esc(q.id) + '" aria-label="حذف سوال" title="حذف">' + svg("i-trash") + "</button></article>";
    }).join("") + "</div></section>";
  }

  function newQAModal() {
    var owned = App.ownedCourses();
    var def = owned[0] ? owned[0].id : "";
    openModal({
      title: "پرسیدن سوال جدید", submit: "ثبت سوال",
      body:
        fld("qcourse", "دوره مربوطه", '<select class="db-sel" id="f-qcourse" name="qcourse">' + courseOptions(def, false) + "</select>") +
        fld("qtitle", "عنوان سوال", '<input class="db-in" id="f-qtitle" name="qtitle" type="text" maxlength="100" placeholder="سوال شما در یک جمله" autocomplete="off">') +
        fld("qbody", "جزئیات", '<textarea class="db-ta" id="f-qbody" name="qbody" maxlength="1500" placeholder="توضیح بدهید به چه مشکلی خورده‌اید و چه کاری کرده‌اید."></textarea>', counter(1500)),
      onSubmit: function (v, form) {
        var errs = {};
        if (v.qtitle.length < 5) errs.qtitle = "عنوان سوال حداقل باید ۵ کاراکتر باشد.";
        if (v.qbody.length < 10) errs.qbody = "جزئیات سوال حداقل باید ۱۰ کاراکتر باشد.";
        if (Object.keys(errs).length) return errs;
        if (App.api && App.api.online()) {
          App.api.newQuestion(v).then(function (res) {
            if (res.ok) {
              closeModal();
              App.toast("سوال شما ثبت شد ✓", "success");
              if (current !== "qa") location.hash = "#qa"; else render(true);
            } else if (res.data && res.data.errors) {
              showErrors(form, res.data.errors);
            } else App.toast((res.data && res.data.error) || "ثبت سوال ناموفق بود.", "error");
          });
          return null; /* wait for the server */
        }
        var list = get("sabz_qa", []);
        list.unshift({ id: uniqueId("Q-", list), course: v.qcourse, title: v.qtitle, text: v.qbody, at: Date.now() });
        if (!put("sabz_qa", list)) return true;
        App.toast("سوال شما ثبت شد ✓", "success");
        if (current !== "qa") location.hash = "#qa"; else render(true);
        return true;
      }
    });
  }

  /* ---------- profile (works for phone AND gmail/email accounts) ---------- */
  function currentRecord() { return user.phone ? App.auth.findByPhone(user.phone) : App.auth.findByIdentity(user.gmail || user.email || ""); }

  function viewProfile() {
    var rec = currentRecord();
    var ident = user.phone || user.gmail || user.email || "";
    var online = App.api && App.api.online();
    var hasPass = online && user.hasPassword !== undefined ? !!user.hasPassword : !!App.auth.hasPasswordFor(ident);
    var st = user.settings || { deals: true, sms: true };

    var html = head("پروفایل من", "مشخصات، رمز عبور و اعلان‌های حساب کاربری");

    /* profile hero */
    html += '<section class="db-card db-prof">' + avatar() +
      '<div class="db-prof-info"><h1 class="db-h1">' + esc(user.name) + "</h1>" +
        '<p class="db-sub">' + (user.bio ? esc(user.bio) : "با تکمیل «درباره من»، پروفایل شما کامل می‌شود.") + "</p>" +
        '<div class="db-prof-meta">' +
          '<span class="db-badge ' + (user.provider === "gmail" || user.provider === "email" ? "is-wait" : "is-ok") + '">' + (user.provider === "gmail" || user.provider === "email" ? "حساب ایمیل" : "حساب موبایل") + "</span>" +
          "<span>عضویت از " + dShort(user.since || Date.now()) + "</span>" +
          (contactLine() ? "<span>" + esc(contactLine()) + "</span>" : "") +
        "</div></div>" +
      '<div class="db-prof-stats">' +
        '<a href="#courses" class="db-stat"><span class="db-stat-ic">' + svg("i-d-bolt") + '</span><div><b>' + fa(App.ownedCourses().length) + '</b><span class="t">دوره من</span></div></a>' +
        '<a href="#orders" class="db-stat"><span class="db-stat-ic">' + svg("i-box") + '</span><div><b>' + fa(App.orders().length) + '</b><span class="t">سفارش</span></div></a>' +
        '<a href="#licenses" class="db-stat"><span class="db-stat-ic">' + svg("i-shield") + '</span><div><b>' + fa(licensesList().length) + '</b><span class="t">لایسنس</span></div></a>' +
      "</div></section>";

    /* info */
    html += '<section class="db-card db-set-sec"><div class="db-set-h">' + svg("i-user") + '<h2 class="db-h2">اطلاعات حساب</h2></div>' +
      '<div class="db-kv"><div><span>روش ورود</span><b>' + (user.provider === "gmail" ? "جیمیل" : "شماره موبایل") + "</b></div>" +
      "<div><span>عضویت از</span><b>" + dShort(user.since || Date.now()) + "</b></div></div>" +
      '<form data-form="profile" novalidate>' +
        '<div class="db-f"><span class="lbl">رنگ آواتار</span><div class="db-colors" role="group" aria-label="رنگ آواتار">' +
          App.AVATAR_COLORS.map(function (c, i) {
            return '<button type="button" class="db-color' + ((user.avatarColor || 0) === i ? " is-active" : "") + '" data-act="color" data-i="' + i + '" style="background:' + c + '" aria-label="رنگ ' + fa(i + 1) + '" aria-pressed="' + ((user.avatarColor || 0) === i) + '"></button>';
          }).join("") + "</div></div>" +
        '<div class="db-two">' +
          fld("pname", "نام و نام خانوادگی", '<input class="db-in" id="f-pname" name="pname" type="text" maxlength="60" autocomplete="name" value="' + esc(user.name) + '">') +
          fld("pphone", (user.provider === "gmail" ? "ایمیل ورود <small>(غیرقابل تغییر)</small>" : "شماره موبایل <small>(غیرقابل تغییر)</small>"), '<input class="db-in" id="f-pphone" type="text" dir="rtl" disabled value="' + esc(contactLine() || "—") + '">') +
        "</div>" +
        fld("pemail", "ایمیل <small>(اختیاری)</small>", '<input class="db-in" id="f-pemail" name="pemail" type="email" dir="ltr" maxlength="80" autocomplete="email" placeholder="name@example.com" value="' + esc(user.email || "") + '">') +
        fld("pbio", "درباره من <small>(اختیاری)</small>", '<input class="db-in" id="f-pbio" name="pbio" type="text" maxlength="80" placeholder="مثلاً: علاقه‌مند به فرانت‌اند و ری‌اکت" value="' + esc(user.bio || "") + '">') +
        '<button type="submit" class="db-btn is-primary">ذخیره تغییرات</button></form></section>';

    /* password — for every account type (phone & gmail) */
    html += '<section class="db-card db-set-sec"><div class="db-set-h">' + svg("i-lock") + '<h2 class="db-h2">' + (hasPass ? "تغییر رمز عبور" : "تعیین رمز عبور") + "</h2></div>" +
      '<form data-form="' + (hasPass ? "pass-change" : "pass-set") + '" novalidate autocomplete="off">' +
        '<input type="text" name="username" autocomplete="username" value="' + esc(ident) + '" class="sr-only" tabindex="-1" aria-hidden="true">' +
        (hasPass ? pw("pcur", "رمز عبور فعلی", "رمز عبور فعلی") : '<p class="db-sub" style="margin:-8px 0 16px">با تعیین رمز، علاوه بر کد تایید می‌توانید با رمز عبور هم وارد شوید.</p>') +
        '<div class="db-two">' +
          pw("pnew", "رمز عبور جدید", "حداقل ۶ کاراکتر") +
          pw("pnew2", "تکرار رمز عبور", "تکرار رمز عبور جدید") +
        "</div>" +
        '<button type="submit" class="db-btn is-primary">' + (hasPass ? "ذخیره رمز جدید" : "ذخیره رمز عبور") + "</button>" +
      "</form></section>";

    /* notifications */
    html += '<section class="db-card db-set-sec"><div class="db-set-h">' + svg("i-bell") + '<h2 class="db-h2">اعلان‌ها</h2></div>' +
      '<div class="db-switch"><div class="t"><b>اطلاع‌رسانی تخفیف‌ها</b><span>خبر دوره‌های تخفیف‌دار و رایگان به شما برسد</span></div>' +
        '<label class="db-sw"><input type="checkbox" data-act="pref" data-p="deals"' + (st.deals !== false ? " checked" : "") + ' aria-label="اطلاع‌رسانی تخفیف‌ها"><i></i></label></div>' +
      '<div class="db-switch"><div class="t"><b>یادآوری جلسات دوره</b><span>وقتی جلسه جدید اضافه شد یادآوری کنیم</span></div>' +
        '<label class="db-sw"><input type="checkbox" data-act="pref" data-p="sms"' + (st.sms !== false ? " checked" : "") + ' aria-label="یادآوری جلسات دوره"><i></i></label></div></section>';

    /* danger */
    html += '<section class="db-card db-set-sec db-danger"><div class="db-set-h is-danger">' + svg("i-alert") + '<h2 class="db-h2">حذف حساب کاربری</h2></div>' +
      "<p>حساب، مشخصات، سفارش‌ها و تیکت‌های شما از این مرورگر پاک می‌شود و قابل بازگشت نیست.</p>" +
      '<button type="button" class="db-btn is-danger" data-act="del-account">حذف حساب</button></section>';
    return html;
  }

  /* ---------- settings (account · security · notifications · look · danger) ----------
     reuses the profile handlers: pass-change/pass-set form, data-act="pref",
     data-act="del-account" — so behaviour stays identical in one place. */
  function viewSettings() {
    var rec = currentRecord();
    var ident = user.phone || user.gmail || user.email || "";
    var online = App.api && App.api.online();
    var hasPass = online && user.hasPassword !== undefined ? !!user.hasPassword : !!App.auth.hasPasswordFor(ident);
    var st = Object.assign({ deals: true, sms: true }, user.settings || {});
    var dark = document.documentElement.getAttribute("data-theme") === "dark";

    var html = head("تنظیمات حساب", "امنیت، اعلان‌ها، ظاهر و مدیریت حساب کاربری");

    /* --- account summary --- */
    html += '<section class="db-card db-set-sec"><div class="db-set-h">' + svg("i-user") + '<h2 class="db-h2">حساب</h2></div>' +
      '<div class="adm-kv">' +
        "<div>روش ورود<b>" + (user.provider === "gmail" || user.provider === "email" ? "ایمیل / جیمیل" : "شماره موبایل") + "</b></div>" +
        '<div>شناسه حساب<b dir="ltr">' + esc(contactLine() || "—") + "</b></div>" +
        "<div>عضویت<b>" + dShort(user.since || Date.now()) + "</b></div>" +
        "<div>رمز عبور<b>" + (hasPass ? "تنظیم شده" : "ندارید (ورود با کد تایید)") + "</b></div>" +
      "</div>" +
      '<div class="db-acts">' +
        '<a href="#profile" class="db-btn is-ghost">' + svg("i-edit") + "ویرایش مشخصات و آواتار</a>" +
        (user.isStaff ? '<a href="' + App.api.ADMIN_PAGE + '" class="db-btn is-ghost">' + svg("i-shield") + "مدیریت سایت</a>" : "") +
      "</div></section>";

    /* --- security --- */
    html += '<section class="db-card db-set-sec"><div class="db-set-h">' + svg("i-lock") + '<h2 class="db-h2">امنیت و رمز عبور</h2></div>' +
      '<form data-form="' + (hasPass ? "pass-change" : "pass-set") + '" novalidate autocomplete="off">' +
        '<input type="text" name="username" autocomplete="username" value="' + esc(ident) + '" class="sr-only" tabindex="-1" aria-hidden="true">' +
        (hasPass ? pw("pcur", "رمز عبور فعلی", "رمز عبور فعلی") : '<p class="db-sub" style="margin:-8px 0 16px">با تعیین رمز، علاوه بر کد تایید می‌توانید با رمز عبور هم وارد شوید.</p>') +
        '<div class="db-two">' +
          pw("pnew", "رمز عبور جدید", "حداقل ۶ کاراکتر") +
          pw("pnew2", "تکرار رمز عبور", "تکرار رمز عبور جدید") +
        "</div>" +
        '<button type="submit" class="db-btn is-primary">' + (hasPass ? "ذخیره رمز جدید" : "تعیین رمز عبور") + "</button>" +
      "</form>" +
      '<p class="adm-note">رمزتان را فراموش کرده‌اید؟ <a href="login.html?switch=1">فراموشی رمز عبور</a> — با کد تایید، رمز جدید می‌سازید.</p></section>';

    /* --- notifications --- */
    html += '<section class="db-card db-set-sec"><div class="db-set-h">' + svg("i-bell") + '<h2 class="db-h2">اعلان‌ها</h2></div>' +
      '<div class="db-switch"><div class="t"><b>اطلاع‌رسانی تخفیف‌ها</b><span>خبر دوره‌های تخفیف‌دار و رایگان به شما برسد</span></div>' +
        '<label class="db-sw"><input type="checkbox" data-act="pref" data-p="deals"' + (st.deals !== false ? " checked" : "") + ' aria-label="اطلاع‌رسانی تخفیف‌ها"><i></i></label></div>' +
      '<div class="db-switch"><div class="t"><b>یادآوری جلسات دوره</b><span>وقتی جلسه جدید اضافه شد یادآوری کنیم</span></div>' +
        '<label class="db-sw"><input type="checkbox" data-act="pref" data-p="sms"' + (st.sms !== false ? " checked" : "") + ' aria-label="یادآوری جلسات دوره"><i></i></label></div></section>';

    /* --- look --- */
    html += '<section class="db-card db-set-sec"><div class="db-set-h">' + svg("i-moon") + '<h2 class="db-h2">ظاهر</h2></div>' +
      '<div class="db-switch"><div class="t"><b>حالت شب</b><span>نمای تیره برای چشم‌های کم‌سوی و شب‌کاری</span></div>' +
        '<label class="db-sw"><input type="checkbox" data-act="theme" id="set-theme"' + (dark ? " checked" : "") + ' aria-label="حالت شب"><i></i></label></div></section>';

    /* --- sign out + danger --- */
    html += '<section class="db-card db-set-sec"><div class="db-set-h">' + svg("i-out") + '<h2 class="db-h2">خروج</h2></div>' +
      '<button type="button" class="db-btn is-ghost" id="db-logout-2">' + svg("i-out") + "خروج از حساب کاربری</button></section>" +
      '<section class="db-card db-set-sec db-danger"><div class="db-set-h is-danger">' + svg("i-alert") + '<h2 class="db-h2">حذف حساب کاربری</h2></div>' +
      "<p>حساب، مشخصات، سفارش‌ها و تیکت‌های شما پاک می‌شود و قابل بازگشت نیست.</p>" +
      '<button type="button" class="db-btn is-danger" data-act="del-account">حذف حساب</button></section>';
    return html;
  }

  /* ---------- coming soon ---------- */
  function viewSoon(r) {
    var s = SOON.filter(function (x) { return x.r === r; })[0];
    var asked = !!get("sabz_notify", {})[r];
    return head(s.t, "") +
      '<section class="db-card db-soon-card db-empty"><div class="db-ico">' + svg(s.i) + "</div>" +
      "<h2>" + s.t + " — به‌زودی</h2><p>" + s.d + " این بخش در حال آماده‌سازی است.</p>" +
      '<div class="db-acts"><button type="button" class="db-btn is-primary" data-act="notify" data-k="' + r + '"' + (asked ? " disabled" : "") + ">" +
        (asked ? svg("i-check") + "خبرتان می‌کنیم" : svg("i-bell") + "وقتی آماده شد خبرم کن") + "</button>" +
      '<a href="#home" class="db-btn is-ghost">بازگشت به پیشخوان</a></div></section>';
  }

  /* =====================================================
     ROUTER
     ===================================================== */
  function routeFromHash() {
    var h = (location.hash || "").replace("#", "");
    return TITLES[h] ? h : "home";
  }
  function render(keepScroll) {
    var html;
    switch (current) {
      case "courses": html = viewCourses(); break;
      case "specials": html = viewSpecials(); break;
      case "orders": html = viewOrders(); break;
      case "licenses": html = viewLicenses(); break;
      case "wallet": html = viewWallet(); break;
      case "tickets": html = viewTickets(); break;
      case "qa": html = viewQA(); break;
      case "profile": html = viewProfile(); break;
      case "settings": html = viewSettings(); break;
      case "home": html = viewHome(); break;
      default: html = viewSoon(current);
    }
    document.title = TITLES[current] + " — پنل سبزلرن";
    main.innerHTML = html;
    main.style.animation = "none"; void main.offsetWidth; main.style.animation = "";
    markNav();
    if (!keepScroll) window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", function () {
    current = routeFromHash();
    ui.ticket = null;
    render();
  });

  /* =====================================================
     EVENTS (delegated on <main>)
     ===================================================== */
  main.addEventListener("click", function (e) {
    var row = e.target.closest("tr.is-click");
    var el = e.target.closest("[data-act]");
    if (row && !el && current === "tickets") { ui.ticket = row.getAttribute("data-id"); render(); return; }
    if (row && !el && current === "orders") {
      var ord = App.orders().filter(function (o) { return o.code === row.getAttribute("data-id"); })[0];
      if (ord) orderDetail(ord);
      return;
    }
    if (!el) return;
    var act = el.getAttribute("data-act"), id = el.getAttribute("data-id");

    switch (act) {
      case "pay-order": payOrder(el.getAttribute("data-id")); break;
      case "cancel-order": cancelOrder(el.getAttribute("data-id")); break;
      case "pay-resume":
        if (App.api && App.api.payResume) {
          App.api.payResume(id).then(function (res) {
            if (res.ok && res.data.redirect) {
              App.toast("در حال انتقال به درگاه پرداخت…", "info");
              setTimeout(function () { location.href = res.data.redirect; }, 600);
            } else App.toast((res.data && res.data.error) || "ادامه پرداخت ناموفق بود.", "error");
          });
        }
        break;
      case "pay-abort":
        App.api.payCancel(id).then(function (res) {
          if (res.ok) { App.toast("شارژ کیف پول لغو شد.", "info"); render(true); }
          else App.toast((res.data && res.data.error) || "لغو پرداخت ناموفق بود.", "error");
        });
        break;
      case "tab": ui.tab = el.getAttribute("data-tab"); render(true); break;
      case "toggle-filter":
        ui.showFilters[el.getAttribute("data-k")] = !showF(el.getAttribute("data-k"));
        render(true);
        break;
      case "filter":
        ui.filters[el.getAttribute("data-k")] = el.getAttribute("data-v");
        render(true);
        break;
      case "copy":
        var copyVal = el.getAttribute("data-copy") || "";
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(copyVal).then(
            function () { App.toast("کد لایسنس کپی شد ✓", "success"); },
            function () { App.toast("کپی خودکار ممکن نشد — کد را دستی انتخاب کنید.", "info"); }
          );
        } else App.toast("کپی خودکار ممکن نشد — کد را دستی انتخاب کنید.", "info");
        break;
      case "lic-view":
        var lic = licensesList().filter(function (l) { return l.id === id; })[0];
        if (lic) licenseCard(lic);
        break;
      case "goto-fav": ui.tab = "fav"; break; /* the link's own #courses navigation follows */
      case "unfav":
        try { localStorage.removeItem("sabz_like_" + id); } catch (err) { /* ignore */ }
        if (App.api && App.api.online()) App.api.setLike(id, false);
        App.toast("از علاقه‌مندی‌ها حذف شد", "info");
        render(true);
        break;
      case "topup": topupModal(); break;
      case "notify":
        var n = get("sabz_notify", {});
        n[el.getAttribute("data-k")] = true;
        put("sabz_notify", n);
        if (App.api && App.api.online()) App.api.notify(el.getAttribute("data-k"));
        App.toast("به‌محض آماده شدن خبرتان می‌کنیم ✓", "success");
        render(true);
        break;
      case "new-ticket": newTicketModal(); break;
      case "open-ticket": ui.ticket = id; render(); break;
      case "tk-back": ui.ticket = null; render(); break;
      case "tk-close":
        updateTicket(id, function (t) { t.status = "closed"; });
        if (App.api && App.api.online()) App.api.ticketStatus(id, "close");
        App.toast("تیکت بسته شد", "info");
        render(true);
        break;
      case "tk-reopen":
        updateTicket(id, function (t) { t.status = "open"; });
        if (App.api && App.api.online()) App.api.ticketStatus(id, "reopen");
        App.toast("تیکت دوباره باز شد", "success");
        render(true);
        break;
      case "tk-del":
        confirmBox("حذف تیکت", "این تیکت و همه پیام‌هایش حذف می‌شود. مطمئنی؟", "بله، حذف شود", function () {
          put("sabz_tk", get("sabz_tk", []).filter(function (t) { return t.id !== id; }));
          if (App.api && App.api.online()) App.api.ticketDelete(id);
          ui.ticket = null;
          App.toast("تیکت حذف شد", "info");
          render();
        });
        break;
      case "new-qa": newQAModal(); break;
      case "qa-del":
        confirmBox("حذف سوال", "این سوال حذف می‌شود. مطمئنی؟", "بله، حذف شود", function () {
          put("sabz_qa", get("sabz_qa", []).filter(function (q) { return q.id !== id; }));
          if (App.api && App.api.online()) App.api.questionDelete(id);
          App.toast("سوال حذف شد", "info");
          render(true);
        });
        break;
      case "color":
        user = App.auth.update({ avatarColor: +el.getAttribute("data-i") });
        if (App.api && App.api.online()) App.api.saveProfile({ avatarColor: +el.getAttribute("data-i") });
        renderSide();
        render(true);
        App.toast("رنگ آواتار عوض شد ✓", "success");
        break;
      case "eye":
        var input = document.getElementById(el.getAttribute("data-for"));
        var show = input.type === "password";
        input.type = show ? "text" : "password";
        el.querySelector("use").setAttribute("href", show ? "#i-eyeoff" : "#i-eye");
        el.classList.toggle("is-on", show);
        el.setAttribute("aria-label", show ? "پنهان کردن رمز عبور" : "نمایش رمز عبور");
        break;
      case "del-account":
        confirmBox("حذف حساب کاربری", "کل اطلاعات حساب شما از این مرورگر حذف می‌شود و این کار <b>قابل بازگشت نیست</b>. مطمئنی؟", "بله، حساب حذف شود", deleteAccount);
        break;
    }
  });

  main.addEventListener("change", function (e) {
    var th = e.target.closest('[data-act="theme"]');
    if (th) {
      applyTheme(th.checked, true);
      App.toast(th.checked ? "حالت شب فعال شد" : "حالت روز فعال شد", "info");
      return;
    }
    var el = e.target.closest('[data-act="pref"]');
    if (!el) return;
    var st = Object.assign({ deals: true, sms: true }, user.settings || {});
    st[el.getAttribute("data-p")] = el.checked;
    user = App.auth.update({ settings: st });
    if (App.api && App.api.online()) App.api.saveProfile({ settings: st });
    var names = { deals: "اطلاع‌رسانی تخفیف‌ها", sms: "یادآوری جلسات دوره" };
    App.toast(names[el.getAttribute("data-p")] + (el.checked ? " فعال شد" : " خاموش شد"), "info");
  });

  main.addEventListener("submit", function (e) {
    var form = e.target.closest("form[data-form]");
    if (!form) return;
    e.preventDefault();
    clearErrors(form);
    var v = readForm(form), errs = {};

    switch (form.getAttribute("data-form")) {
      case "tk-reply":
        if (v.rtext.length < 2) { showErrors(form, { rtext: "متن پیام را بنویسید." }); return; }
        if (App.api && App.api.online()) {
          var sendBtn = form.querySelector("button[type=submit]");
          if (sendBtn) sendBtn.disabled = true;
          App.api.ticketReply(ui.ticket, v.rtext).then(function (res) {
            if (sendBtn) sendBtn.disabled = false;
            if (res.ok) {
              App.toast("پیام شما ارسال شد ✓", "success");
              render(true); /* server list arrives via tickets:sync; this paints instantly */
            } else App.toast((res.data && res.data.error) || "ارسال پیام ناموفق بود.", "error");
          });
          return;
        }
        updateTicket(ui.ticket, function (t) { (t.messages = t.messages || []).push({ at: Date.now(), text: v.rtext }); t.status = "open"; });
        App.toast("پیام شما ارسال شد ✓", "success");
        render(true);
        break;

      case "profile":
        if (v.pname.length < 3) errs.pname = "نام حداقل باید ۳ حرف باشد.";
        if (v.pemail && !App.isEmail(v.pemail)) errs.pemail = "فرمت ایمیل درست نیست.";
        else if (v.pemail) {
          var other = App.auth.findByEmail(v.pemail);
          if (other && other.phone !== user.phone) errs.pemail = "این ایمیل برای حساب دیگری ثبت شده است.";
        }
        if (Object.keys(errs).length) { showErrors(form, errs); return; }
        if (App.api && App.api.online()) {
          var pBtn = form.querySelector("button[type=submit]");
          if (pBtn) pBtn.disabled = true;
          App.api.saveProfile({ name: v.pname, email: v.pemail, bio: v.pbio }).then(function (res) {
            if (pBtn) pBtn.disabled = false;
            if (res.ok) {
              user = App.auth.user() || user;
              renderSide();
              render(true);
              App.toast("مشخصات شما ذخیره شد ✓", "success");
            } else if (res.data && res.data.errors) {
              showErrors(form, res.data.errors);
            } else App.toast((res.data && res.data.error) || "ذخیره مشخصات ناموفق بود.", "error");
          });
          return;
        }
        user = App.auth.update({ name: v.pname, email: v.pemail, bio: v.pbio });
        renderSide();
        render(true);
        App.toast("مشخصات شما ذخیره شد ✓", "success");
        break;

      case "pass-set":
      case "pass-change":
        var changing = form.getAttribute("data-form") === "pass-change";
        var ident = user.phone || user.gmail || user.email || "";
        if (v.pnew.length < 6) errs.pnew = "رمز عبور حداقل باید ۶ کاراکتر باشد.";
        if (v.pnew2 !== v.pnew) errs.pnew2 = "تکرار رمز عبور با رمز جدید یکسان نیست.";
        if (Object.keys(errs).length) { showErrors(form, errs); return; }
        if (App.api && App.api.online()) {
          var pwBtn = form.querySelector("button[type=submit]");
          if (pwBtn) pwBtn.disabled = true;
          App.api.changePassword(changing ? v.pcur : undefined, v.pnew).then(function (res) {
            if (pwBtn) pwBtn.disabled = false;
            if (res.ok) {
              user = App.auth.user() || user;
              user.hasPassword = true;
              App.toast(changing ? "رمز عبور عوض شد ✓" : "رمز عبور ذخیره شد ✓", "success");
              render(true);
            } else if (res.data && res.data.errors) {
              showErrors(form, res.data.errors);
            } else showErrors(form, { pcur: (res.data && res.data.error) || "تغییر رمز ناموفق بود." });
          });
          return;
        }
        if (changing && !App.auth.checkPasswordFor(ident, v.pcur)) errs.pcur = "رمز عبور فعلی درست نیست.";
        if (Object.keys(errs).length) { showErrors(form, errs); return; }
        App.auth.setPasswordFor(ident, v.pnew);
        user = App.auth.user() || user;
        user.hasPassword = true;
        App.toast(changing ? "رمز عبور عوض شد ✓" : "رمز عبور ذخیره شد ✓", "success");
        render(true);
        break;
    }
  });

  function deleteAccount() {
    if (App.api && App.api.online()) App.api.deleteAccount();
    ["sabz_tk", "sabz_qa", "sabz_tx", "sabz_wallet", "sabz_notify", "sabz_lic"].forEach(function (k) { App.store.remove(key(k)); });
    /* likes and comments of this account also belong to it — clear them too */
    try {
      var kill = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if ((k && k.indexOf("sabz_like_") === 0 && localStorage.getItem(k) === UID) ||
            (k && k.indexOf("sabz_comments_") === 0)) kill.push(k);
      }
      kill.forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) { /* storage blocked */ }
    if (App.api && App.api.online()) App.api.wipeSession();
    App.auth.removeAccount({ phone: user.phone, gmail: user.gmail });
    App.store.remove("sabz_user");
    App.emit("auth:change", null);
    App.toast("حساب شما حذف شد", "info");
  }

  /* =====================================================
     INIT
     ===================================================== */
  /* returning from the payment gateway (wallet recharge): ?paid=CODE */
  (function gatewayReturn() {
    var q = new URLSearchParams(location.search);
    var paid = q.get("paid"), canceled = q.get("canceled");
    if (!paid && !canceled) return;
    try { history.replaceState(null, "", location.pathname + location.hash); } catch (e) { /* ignore */ }
    if (paid && App.api && App.api.online()) {
      App.api.payStatus(paid).then(function (res) {
        if (res.ok && res.data.payment && res.data.payment.status === "paid") {
          App.toast("پرداخت با موفقیت انجام شد و کیف پول شما شارژ شد 🎉", "success");
        } else if (res.ok) {
          App.toast("پرداخت هنوز تایید نشده است.", "info");
        } else {
          App.toast((res.data && res.data.error) || "بررسی وضعیت پرداخت ناموفق بود.", "error");
        }
        if (App.api.refresh) App.api.refresh({ wallet: true });
      });
    } else if (canceled) {
      App.toast("پرداخت لغو شد؛ می‌توانید از «افزایش موجودی» دوباره تلاش کنید.", "info");
    }
    current = "wallet";
  })();
  current = routeFromHash();
  renderSide();
  render(true);
})();
