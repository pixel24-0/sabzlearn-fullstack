/* =====================================================
   SabzLearn — Auth flow (login · register · OTP · password)
   Single page (login.html) with 6 views:
     login → otp → done                (existing account, code login)
     login → otp ⇄ pass → done          (existing account, password login)
     login → register → otp → done      (new account)
     pass  → otp(reset) → newpass → done (forgot password)
   NOTE: this is a front-end demo — there is no SMS / e-mail gateway, so
   the generated code is shown on screen. Replace sendCode() with a real
   API call when a backend exists.
   ===================================================== */
(function () {
  "use strict";
  var App = window.App;
  if (!App) return;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var fa = App.faNum;

  /* ---------- safe redirect target ---------- */
  var params = new URLSearchParams(location.search);
  var next = params.get("next") || "index.html";
  if (!/^[a-z0-9-]+\.html([?][A-Za-z0-9=&_%.-]*)?(#[a-z0-9-]*)?$/.test(next) || /^login\.html/.test(next)) next = "index.html";

  /* already signed in → straight to the destination (unless ?switch=1) */
  /* a local session counts only when its account still exists in the local
     registry — server-backed sessions (Django running) skip that check and
     are validated by the API bridge instead */
  var sess = App.auth.user();
  if (sess && !(App.api && App.api.hintOnline()) &&
      !(sess.name && (sess.phone ? App.auth.findByPhone(sess.phone) : sess.email && App.auth.findByEmail(sess.email)))) {
    App.store.remove("sabz_user");
    sess = null;
  }
  var alreadyIn = !!sess && !params.has("switch");

  /* token present but the cached profile isn't there yet: the API bridge
     is validating the token in the background (boot → /me/).  When the
     session lands, go straight to the destination instead of showing the
     form; if the token turns out to be dead, the form stays as-is. */
  if (!sess && App.api && App.api.token() && !params.has("switch")) {
    App.on("auth:change", function (u) {
      if (u && state.view !== "done") location.replace(next);
    });
  }

  /* ---------- environment problems get a visible message, never a silent failure ---------- */
  function banner(msg) {
    var b = document.getElementById("au-banner");
    if (!b) {
      b = document.createElement("p");
      b.id = "au-banner";
      b.className = "au-banner";
      b.setAttribute("role", "alert");
      var stack = document.querySelector(".au-stack");
      stack.parentNode.insertBefore(b, stack);
    }
    b.textContent = msg;
  }
  if (!App.storageOk()) {
    banner("ذخیره‌سازی مرورگر شما غیرفعال است (حالت ناشناس یا مسدود بودن کوکی/داده‌های سایت)؛ ورود و ثبت‌نام کار نمی‌کند. آن را فعال کنید یا از پنجره‌ی عادی مرورگر استفاده کنید.");
  }
  window.addEventListener("error", function () {
    banner("خطایی رخ داد. صفحه را با Ctrl+F5 دوباره بارگذاری کنید.");
  });

  /* ---------- state ---------- */
  var OTP_LEN = 5;
  var OTP_TTL = 120;         /* seconds */
  var MAX_TRIES = 5;
  var state = {
    view: "login",
    history: [],             /* for the back arrow */
    purpose: "login",        /* login | register | reset */
    target: null,            /* registry record (existing account) */
    pending: null,           /* registration form data */
    code: "",
    resetToken: "",          /* server token after a successful "reset" OTP */
    expires: 0,
    tries: 0,
    sentTo: "",
    timer: null,
    pwFails: 0,
    pwLockUntil: 0
  };

  if (alreadyIn) {
    $("#al-name").textContent = sess.name;
    var cont = $("#al-continue");
    cont.setAttribute("href", next);
    /* hard guarantee: even if the link's default navigation is swallowed
       (extension / stale script), the click still sends the user onward */
    cont.addEventListener("click", function (e) {
      e.preventDefault();
      location.assign(next);
    });
    /* staff accounts also get a shortcut into the management page */
    if (sess.isStaff) {
      var adm = document.createElement("a");
      adm.className = "au-btn au-btn-ghost";
      adm.href = App.api.ADMIN_PAGE;
      adm.textContent = "ورود به پنل مدیریت";
      adm.style.textDecoration = "none";
      cont.parentNode.insertBefore(adm, cont.nextSibling);
    }
    var leftAlready = false;
    $("#al-switch").addEventListener("click", function () {
      leftAlready = true;                    /* never auto-continue over the user's choice */
      /* the server-backed session must die too, otherwise the silent
         restore in boot() resurrects it and the user can never switch */
      if (App.api && App.api.online()) App.api.wipeSession();
      App.store.remove("sabz_user");
      App.syncHeader();
      location.replace("login.html?switch=1" + (params.get("next") ? "&next=" + encodeURIComponent(params.get("next")) : ""));
    });
    /* a server-backed session can still be revoked (expired token) —
       refresh the page when the bridge announces the logout */
    App.on("auth:change", function (u) {
      if (!u && !leftAlready && $(".au-view.is-open") && $(".au-view.is-open").getAttribute("data-view") === "already") location.reload();
    });
    /* auto-continue: this screen exists to take the user where they were
       heading — do it without waiting for a click.  A hop counter keeps a
       pathological environment from ping-ponging forever: after 3
       automatic round-trips the button goes back to manual. */
    var hops = 0;
    try { hops = parseInt(sessionStorage.getItem("sabz_al_hops") || "0", 10) || 0; } catch (e) { /* blocked */ }
    if (!params.has("switch")) {
      hops += 1;
      try { sessionStorage.setItem("sabz_al_hops", String(hops)); } catch (e) { /* blocked */ }
    }
    if (hops <= 3) {
      setTimeout(function () {
        if (leftAlready) return;
        var v = $(".au-view.is-open");
        if (v && v.getAttribute("data-view") === "already") location.replace(next);
      }, 1400);
    }
  } else {
    try { sessionStorage.setItem("sabz_al_hops", "0"); } catch (e) { /* blocked */ }
  }

  /* ---------- view switching ---------- */
  var views = $$(".au-view");
  function show(name, opts) {
    opts = opts || {};
    if (!opts.back && state.view !== name && state.view !== "done") state.history.push(state.view);
    state.view = name;
    views.forEach(function (v) { v.classList.toggle("is-open", v.getAttribute("data-view") === name); });
    var v = $('[data-view="' + name + '"]');
    var first = v && (name === "otp" ? v.querySelector(".au-otp input") : v.querySelector("input.au-input"));
    if (first) setTimeout(function () { first.focus(); }, 40);
    if (name !== "otp") stopTimer();
    if (window.history && history.replaceState) {
      history.replaceState(null, "", location.pathname + location.search + (name === "register" ? "#register" : ""));
    }
  }
  function goBack() {
    var prev = state.history.pop() || "login";
    show(prev, { back: true });
  }

  /* ---------- tiny helpers ---------- */
  function setErr(fieldId, msg) {
    var f = $("#" + fieldId);
    if (!f) return;
    f.classList.toggle("is-err", !!msg);
    var e = $(".au-err", f);
    if (e) e.textContent = msg || "";
    var inp = $("input", f);
    if (inp) inp.setAttribute("aria-invalid", msg ? "true" : "false");
  }
  function clearErr(form) { $$(".au-field", form).forEach(function (f) { setErr(f.id, ""); }); }
  function busy(btn, on) { btn.classList.toggle("is-loading", !!on); btn.disabled = !!on; }
  function fakeLatency(fn, ms) { setTimeout(fn, ms || 350); } /* feels like a real request */
  function mmss(sec) {
    var m = Math.floor(sec / 60), s = sec % 60;
    return fa((m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s);
  }
  function randCode() {
    var n;
    if (window.crypto && crypto.getRandomValues) {
      var a = new Uint32Array(1); crypto.getRandomValues(a); n = a[0] % 90000;
    } else n = Math.floor(Math.random() * 90000);
    return String(10000 + n);
  }
  function persist(rec) {
    /* session from the registry record (never stores the password hash in the session) */
    var patch = { name: rec.name, email: rec.email || "", provider: rec.provider || "phone" };
    if (rec.phone) patch.phone = rec.phone;      /* only defined keys, so nothing in the record is overwritten */
    if (rec.gmail) patch.gmail = rec.gmail;
    return App.auth.save(patch);
  }

  /* ---------- eye toggles ---------- */
  $$("[data-eye]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var inp = document.getElementById(btn.getAttribute("data-eye"));
      var on = inp.type === "password";
      inp.type = on ? "text" : "password";
      btn.classList.toggle("is-on", on);
      btn.setAttribute("aria-label", on ? "پنهان کردن رمز عبور" : "نمایش رمز عبور");
      btn.innerHTML = '<svg class="ic" aria-hidden="true"><use href="#' + (on ? "i-eyeoff" : "i-eye") + '"/></svg>';
      inp.focus();
    });
  });

  /* ---------- generic navigation links ---------- */
  $$("[data-go]").forEach(function (b) {
    b.addEventListener("click", function () { show(b.getAttribute("data-go")); });
  });
  $$("[data-back]").forEach(function (b) { b.addEventListener("click", goBack); });

  /* digits typed in Persian/Arabic are normalised as the user types */
  function bindFaDigits(input) {
    input.addEventListener("input", function () {
      var v = input.value, n = App.enNum(v);
      if (/^[\d\s+()-]*$/.test(n)) {            /* looks like a phone number → show Persian digits */
        var f = fa(n);
        if (f !== v) input.value = f;
      }
    });
  }

  /* =====================================================
     1) LOGIN
     ===================================================== */
  if (alreadyIn) { $$(".au-view").forEach(function (v) { v.classList.toggle("is-open", v.getAttribute("data-view") === "already"); }); }
  var formLogin = $("#v-login");
  var loginId = $("#login-id");
  bindFaDigits(loginId);
  formLogin.addEventListener("submit", function (e) {
    e.preventDefault();
    clearErr(formLogin);
    var raw = loginId.value.trim();
    if (!raw) return setErr("f-login-id", "شماره موبایل یا ایمیل را وارد کنید.");
    var isMail = App.isEmail(raw);
    var phone = isMail ? "" : App.normalizePhone(raw);
    if (!isMail && !phone) return setErr("f-login-id", "شماره موبایل یا ایمیل معتبر نیست. (مثال: ۰۹۱۲۳۴۵۶۷۸۹)");

    var btn = $(".au-btn", formLogin);
    busy(btn, true);
    /* decide online vs offline only after the boot ping settles — a click
       during the first seconds of the page load must not take the wrong
       path on a server-backed site (the classic "can't sign in" race) */
    function runLoginFlow() {
      if (App.api && App.api.online()) {
        /* let the server decide: known account → OTP, unknown → registration */
        fakeLatency(function () {
          busy(btn, false);
          state.target = { phone: phone || null, email: isMail ? raw : "" };
          sendCode("login", raw, isMail);
          show("otp");
        });
        return;
      }
      fakeLatency(function () {
        busy(btn, false);
        var rec = isMail ? App.auth.findByEmail(raw) : App.auth.findByPhone(phone);
        if (!rec) {
          /* unknown account → registration (email-only since the new policy) */
          if (isMail) $("#reg-email").value = raw;
          show("register");
          App.toast(isMail
            ? "حسابی با این مشخصات پیدا نشد؛ ثبت‌نام را تکمیل کنید."
            : "حسابی با این شماره پیدا نشد؛ ثبت‌نام فقط با ایمیل انجام می‌شود.", "info");
          return;
        }
        state.target = rec;
        sendCode("login", rec.phone || rec.email || rec.gmail, isMail && !rec.phone);
        show("otp");
      });
    }
    if (App.api && App.api.whenReady) App.api.whenReady(runLoginFlow);
    else runLoginFlow();
  });

  /* =====================================================
     2) REGISTER
     ===================================================== */
  var formReg = $("#v-register");
  formReg.addEventListener("submit", function (e) {
    e.preventDefault();
    clearErr(formReg);
    /* registration is EMAIL-ONLY now (phone accounts exist from before) */
    var name = $("#reg-name").value.trim().replace(/\s+/g, " ");
    var email = $("#reg-email").value.trim().toLowerCase();
    var pass = $("#reg-pass").value;
    var ok = true;

    if (name.length < 3) { setErr("f-reg-name", "نام و نام خانوادگی را کامل وارد کنید."); ok = false; }
    if (!App.isEmail(email)) { setErr("f-reg-email", "یک ایمیل یا جیمیل معتبر وارد کنید. (مثال: name@gmail.com)"); ok = false; }
    else if (App.auth.findByEmail(email)) { setErr("f-reg-email", "این ایمیل قبلاً ثبت‌نام کرده است؛ وارد شوید."); ok = false; }
    if (pass.length < 6) { setErr("f-reg-pass", "رمز عبور باید حداقل ۶ کاراکتر باشد."); ok = false; }
    if (!ok) { var bad = $(".au-field.is-err input", formReg); if (bad) bad.focus(); return; }

    var btn = $(".au-btn", formReg);
    busy(btn, true);
    /* same boot-settle rule as the login flow */
    function runRegFlow() {
      fakeLatency(function () {
        busy(btn, false);
        state.pending = { name: name, email: email, pass: pass };
        state.target = null;
        sendCode("register", email, true);
        show("otp");
      });
    }
    if (App.api && App.api.whenReady) App.api.whenReady(runRegFlow);
    else runRegFlow();
  });

  /* =====================================================
     3) OTP
     ===================================================== */
  var formOtp = $("#v-otp");
  var boxes = $$("#otp-boxes input");
  var otpErr = $("#otp-err");
  var otpWrap = $("#otp-boxes");

  function stopTimer() { if (state.timer) { clearInterval(state.timer); state.timer = null; } }
  function startTimer() {
    stopTimer();
    var tick = function () {
      var left = Math.max(0, Math.round((state.expires - Date.now()) / 1000));
      $("#otp-timer").textContent = mmss(left);
      if (left <= 0) {
        stopTimer();
        $("#otp-timer-row").style.display = "none";
        $("#otp-resend").style.display = "block";
      }
    };
    tick();
    state.timer = setInterval(tick, 1000);
  }
  /* the demo-code box label changes when the flow falls back to sandbox */
  function setDemoLabel(kind) {
    var l = $("#otp-demo-label");
    if (l) l.textContent = kind === "sandbox"
      ? "اتصال به سرور برقرار نشد — حالت سندباکس فعال است، کد شما: "
      : "نسخه نمایشی (بدون پیامک) — کد شما: ";
  }
  /* server unreachable → sandbox OTP generated locally, shown on screen,
     verified locally: the user is never stuck mid-flow */
  function sandboxOtp() {
    state.sandbox = true;
    state.code = randCode();
    $("#otp-demo-code").textContent = fa(state.code);
    setDemoLabel("sandbox");
    App.toast("اتصال به سرور برقرار نشد؛ حالت سندباکس فعال شد و کد همین‌جا نمایش داده شد.", "info");
  }
  function sendCode(purpose, to, viaMail) {
    state.purpose = purpose;
    state.sandbox = false;
    state.resetToken = "";
    var isMail = viaMail || App.isEmail(to);
    $("#otp-to").textContent = isMail ? to : fa(to);
    var via = $("#otp-via");
    if (via) via.textContent = isMail ? "(ایمیلی)" : "(پیامکی)";
    $("#otp-timer-row").style.display = "";
    $("#otp-resend").style.display = "none";
    $("#otp-submit").textContent = purpose === "register" ? "تایید و ساخت حساب" : "تایید و ورود";
    /* "login with password" only makes sense for an existing account that has one */
    var tIdent = state.target ? (state.target.phone || state.target.gmail || state.target.email || "") : "";
    var canPass = purpose === "login" && tIdent && App.auth.hasPasswordFor(tIdent);
    if (App.api && App.api.online()) canPass = purpose === "login" && !!tIdent;
    $("#otp-alt").style.display = canPass ? "flex" : "none";
    boxes.forEach(function (b) { b.value = ""; b.classList.remove("is-filled"); });
    otpWrap.classList.remove("is-err");
    otpErr.textContent = "";

    if (App.api && App.api.online()) {
      /* server-side OTP (no SMS gateway in the demo — the code comes
         back in the response and is shown on screen, like the local one) */
      state.code = "";
      setDemoLabel("live");
      $("#otp-demo-code").textContent = "…";
      App.api.requestCode(to, purpose).then(function (res) {
        if (res.ok) {
          state.code = res.data.dev_code || "";
          if (res.data.name && !state.target) state.target = { name: res.data.name };
          else if (res.data.name && state.target && !state.target.name) state.target.name = res.data.name;
          $("#otp-demo-code").textContent = fa(state.code || "—");
        } else if (res.status === 0) {
          sandboxOtp();
        } else if (res.data && res.data.errors) {
          handleCodeError(purpose, res.data.errors);
        } else {
          otpErr.textContent = "ارسال کد ناموفق بود؛ اتصال اینترنت را بررسی کنید.";
          $("#otp-timer-row").style.display = "none";
          $("#otp-resend").style.display = "block";
        }
      });
    } else {
      sandboxOtp();
    }
    state.expires = Date.now() + OTP_TTL * 1000;
    state.tries = 0;
    state.sentTo = to || "";
    startTimer();
  }

  /* the server refused to send a code (unknown account / already registered) */
  function handleCodeError(purpose, errors) {
    var msg = errors.identity || errors.phone || errors.email || "ارسال کد ناموفق بود.";
    if (purpose === "login" && errors.__notfound__) {
      /* same UX as the offline flow: continue as registration */
      var raw = state.sentTo || "";
      if (App.isEmail(raw)) $("#reg-email").value = raw;
      state.history = [];
      show("register");
      App.toast(App.isEmail(raw)
        ? "حسابی با این مشخصات پیدا نشد؛ ثبت‌نام را تکمیل کنید."
        : "حسابی با این شماره پیدا نشد؛ ثبت‌نام فقط با ایمیل انجام می‌شود.", "info");
      return;
    }
    if (purpose === "register") {
      state.history = [];
      show("register");
      if (errors.email) setErr("f-reg-email", errors.email);
      else if (errors.identity) setErr("f-reg-email", errors.identity);
      else App.toast(msg, "error");
      return;
    }
    otpErr.textContent = msg;
    $("#otp-timer-row").style.display = "none";
    $("#otp-resend").style.display = "block";
  }
  function otpValue() { return App.enNum(boxes.map(function (b) { return b.value; }).join("")); }

  boxes.forEach(function (box, i) {
    box.addEventListener("input", function () {
      var d = App.enNum(box.value).replace(/\D/g, "");
      box.value = fa(d.slice(-1));
      box.classList.toggle("is-filled", !!box.value);
      otpWrap.classList.remove("is-err");
      otpErr.textContent = "";
      if (box.value && i < OTP_LEN - 1) boxes[i + 1].focus();
      if (otpValue().length === OTP_LEN) verifyOtp();   /* auto-submit on the 5th digit */
    });
    box.addEventListener("keydown", function (e) {
      if (e.key === "Backspace" && !box.value && i > 0) { boxes[i - 1].focus(); boxes[i - 1].value = ""; boxes[i - 1].classList.remove("is-filled"); e.preventDefault(); }
      else if (e.key === "ArrowLeft" && i > 0) { boxes[i - 1].focus(); e.preventDefault(); }
      else if (e.key === "ArrowRight" && i < OTP_LEN - 1) { boxes[i + 1].focus(); e.preventDefault(); }
    });
    box.addEventListener("focus", function () { box.select(); });
    box.addEventListener("paste", function (e) {
      var t = (e.clipboardData || window.clipboardData).getData("text");
      var d = App.enNum(t).replace(/\D/g, "").slice(0, OTP_LEN);
      if (!d) return;
      e.preventDefault();
      d.split("").forEach(function (ch, k) { if (boxes[k]) { boxes[k].value = fa(ch); boxes[k].classList.add("is-filled"); } });
      boxes[Math.min(d.length, OTP_LEN - 1)].focus();
      if (d.length === OTP_LEN) verifyOtp();
    });
  });

  $("#otp-demo").addEventListener("click", function () {
    state.code.split("").forEach(function (ch, k) { boxes[k].value = fa(ch); boxes[k].classList.add("is-filled"); });
    boxes[OTP_LEN - 1].focus();
    verifyOtp();
  });
  $("#otp-resend").addEventListener("click", function () {
    sendCode(state.purpose, state.sentTo, App.isEmail(state.sentTo));
    boxes[0].focus();
    App.toast("کد جدید ارسال شد.", "success");
  });

  var verifying = false;
  function verifyOtp() {
    if (verifying) return;                       /* Enter + auto-submit can't double fire */
    var code = otpValue();
    if (code.length < OTP_LEN) { otpErr.textContent = "کد " + fa(OTP_LEN) + " رقمی را کامل وارد کنید."; return; }
    if (Date.now() > state.expires) { otpErr.textContent = "مهلت کد تمام شده است؛ کد جدید دریافت کنید."; return; }
    if (code !== state.code) {
      state.tries++;
      otpWrap.classList.remove("is-err"); void otpWrap.offsetWidth; otpWrap.classList.add("is-err");
      if (state.tries >= MAX_TRIES) {
        state.code = "";                          /* invalidate */
        state.expires = 0;
        otpErr.textContent = "تعداد تلاش‌ها بیش از حد مجاز بود؛ کد جدید دریافت کنید.";
        $("#otp-timer-row").style.display = "none";
        $("#otp-resend").style.display = "block";
        stopTimer();
      } else {
        otpErr.textContent = "کد وارد شده صحیح نیست. (" + fa(MAX_TRIES - state.tries) + " تلاش باقی مانده)";
      }
      boxes.forEach(function (b) { b.value = ""; b.classList.remove("is-filled"); });
      boxes[0].focus();
      return;
    }
    verifying = true;
    var btn = $("#otp-submit");
    busy(btn, true);

    function otpDone() {
      busy(btn, false);
      verifying = false;
      stopTimer();
      state.code = "";
    }

    if (App.api && App.api.online() && !state.sandbox) {
      /* server-side verification (register sends the profile along) */
      var profile = null;
      if (state.purpose === "register" && state.pending) {
        profile = { name: state.pending.name, email: state.pending.email, pass: state.pending.pass };
      }
      App.api.verifyCode(state.sentTo, code, state.purpose, profile).then(function (res) {
        if (res.ok) {
          otpDone();
          if (state.purpose === "reset") {
            state.resetToken = res.data.reset_token || "";
            $("#newpass-user").value = state.target && state.target.phone ? state.target.phone : state.sentTo;
            show("newpass");
            return;
          }
          App.api.setSession(res.data.token, res.data.user);
          done(res.data.user.name);
        } else {
          busy(btn, false);
          verifying = false;
          var msg = (res.data && res.data.error) || "تایید کد ناموفق بود.";
          otpWrap.classList.remove("is-err"); void otpWrap.offsetWidth; otpWrap.classList.add("is-err");
          if (res.status === 0) msg = "ارتباط با سرور برقرار نشد؛ دوباره تلاش کنید.";
          otpErr.textContent = msg;
          boxes.forEach(function (b) { b.value = ""; b.classList.remove("is-filled"); });
          boxes[0].focus();
        }
      });
      return;
    }

    fakeLatency(function () {
      otpDone();
      if (state.purpose === "register") {
        var p = state.pending;
        /* email-only registration — identity keyed as gmail/email in the registry */
        var session = App.auth.save({ gmail: p.email, email: p.email, name: p.name, provider: "email" });
        App.auth.setPasswordFor(p.email, p.pass);
        state.pending = null;
        done(session.name);
      } else if (state.purpose === "reset") {
        $("#newpass-user").value = state.target.phone || state.target.email || "";
        show("newpass");
      } else {
        if (!state.target) {                       /* defensive: login OTP without a resolved account */
          otpErr.textContent = "حسابی با این مشخصات پیدا نشد؛ دوباره تلاش کنید.";
          return;
        }
        /* sandbox fallback: the account lives on the (unreachable) server,
           not in the local registry — resolve what we can and carry on */
        var tgt = state.target;
        if (!tgt.name) {
          var rec2 = tgt.phone ? App.auth.findByPhone(tgt.phone) : (tgt.email ? App.auth.findByEmail(tgt.email) : null);
          if (rec2) tgt = rec2;
          else tgt = { name: tgt.email || (tgt.phone ? fa(tgt.phone) : state.sentTo) || "کاربر", email: tgt.email || "", phone: tgt.phone || null };
        }
        done(persist(tgt).name);
      }
    }, 300);
  }
  formOtp.addEventListener("submit", function (e) { e.preventDefault(); verifyOtp(); });

  /* =====================================================
     4) PASSWORD LOGIN  (+ switch to code / forgot)
     ===================================================== */
  var formPass = $("#v-pass");
  $("#otp-to-pass").addEventListener("click", function () {
    var rec = state.target;
    $("#pass-who").innerHTML = "حساب <b></b>";
    $("#pass-who b").textContent = rec.name;
    $("#pass-user").value = rec.phone || rec.gmail || rec.email || "";
    $("#pass-input").value = "";
    clearErr(formPass);
    show("pass");
  });
  $("#pass-to-otp").addEventListener("click", function () {
    sendCode("login", state.target.phone || state.target.email, !state.target.phone);
    show("otp");
  });
  $("#pass-forgot").addEventListener("click", function () {
    sendCode("reset", state.target.phone || state.target.email, !state.target.phone);
    show("otp");
  });
  formPass.addEventListener("submit", function (e) {
    e.preventDefault();
    clearErr(formPass);
    var left = Math.ceil((state.pwLockUntil - Date.now()) / 1000);
    if (left > 0) return setErr("f-pass", "تلاش‌های ناموفق زیاد بود؛ " + fa(left) + " ثانیه دیگر دوباره امتحان کنید.");
    var pw = $("#pass-input").value;
    if (!pw) return setErr("f-pass", "رمز عبور را وارد کنید.");
    var btn = $(".au-btn", formPass);
    busy(btn, true);

    if (App.api && App.api.online()) {
      var identity = $("#pass-user").value || state.sentTo || "";
      App.api.loginPassword(identity, pw).then(function (res) {
        busy(btn, false);
        if (res.ok) {
          state.pwFails = 0;
          App.api.setSession(res.data.token, res.data.user);
          done(res.data.user.name);
          return;
        }
        state.pwFails++;
        var msg = (res.data && res.data.error) || "رمز عبور اشتباه است.";
        if (res.status === 0) msg = "ارتباط با سرور برقرار نشد؛ دوباره تلاش کنید.";
        if (state.pwFails >= MAX_TRIES) {
          state.pwFails = 0;
          state.pwLockUntil = Date.now() + 30000;
          setErr("f-pass", "تلاش‌های ناموفق زیاد بود؛ ۳۰ ثانیه صبر کنید یا با کد تایید وارد شوید.");
        } else setErr("f-pass", msg);
        $("#pass-input").select();
      });
      return;
    }

    fakeLatency(function () {
      busy(btn, false);
      if (!App.auth.checkPassword(state.target.phone, pw)) {
        state.pwFails++;
        if (state.pwFails >= MAX_TRIES) { state.pwFails = 0; state.pwLockUntil = Date.now() + 30000; setErr("f-pass", "تلاش‌های ناموفق زیاد بود؛ ۳۰ ثانیه صبر کنید یا با کد تایید وارد شوید."); }
        else setErr("f-pass", "رمز عبور اشتباه است.");
        $("#pass-input").select();
        return;
      }
      state.pwFails = 0;
      done(persist(state.target).name);
    }, 400);
  });

  /* =====================================================
     5) NEW PASSWORD (after "forgot password" OTP)
     ===================================================== */
  var formNew = $("#v-newpass");
  formNew.addEventListener("submit", function (e) {
    e.preventDefault();
    clearErr(formNew);
    var a = $("#np1").value, b = $("#np2").value;
    if (a.length < 6) return setErr("f-np1", "رمز عبور باید حداقل ۶ کاراکتر باشد.");
    if (a !== b) return setErr("f-np2", "رمز عبور و تکرار آن یکسان نیست.");

    if (App.api && App.api.online()) {
      if (!state.resetToken) return setErr("f-np1", "اعتبارسنجی بازیابی منقضی شده؛ از ابتدا وارد شوید.");
      var btn = $(".au-btn", formNew);
      busy(btn, true);
      App.api.resetPassword(state.sentTo, state.resetToken, a).then(function (res) {
        busy(btn, false);
        if (res.ok) {
          App.toast("رمز عبور با موفقیت تغییر کرد.", "success");
          App.api.setSession(res.data.token, res.data.user);
          done(res.data.user.name);
        } else {
          setErr("f-np1", (res.data && res.data.error) || "تغییر رمز ناموفق بود؛ دوباره تلاش کنید.");
        }
      });
      return;
    }

    var nIdent = state.target ? (state.target.phone || state.target.gmail || state.target.email || "") : state.sentTo;
    if (!nIdent) return setErr("f-np1", "حساب هدف پیدا نشد؛ دوباره تلاش کنید.");
    App.auth.setPasswordFor(nIdent, a);
    App.toast("رمز عبور با موفقیت تغییر کرد.", "success");
    done(persist(App.auth.findByIdentity(nIdent) || state.target).name);
  });

  /* =====================================================
     6) DONE → redirect
     ===================================================== */
  function done(name) {
    $("#done-title").textContent = "خوش آمدی" + (name ? " " + name.split(" ")[0] : "") + "!";
    $("#done-link").setAttribute("href", next);
    show("done");
    setTimeout(function () { location.replace(next); }, 1100);
  }

  /* ---------- entry: #register opens the sign-up view ---------- */
  if (location.hash === "#register") { show("register"); state.history = ["login"]; }
})();
