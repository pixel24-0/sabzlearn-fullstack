/* =====================================================
   SabzLearn — Static site pages
   articles · article · about · contact · faq · rules · teachers
   Load order: icons.js -> data.js -> app.js -> api.js -> layout.js -> pages.js
   ===================================================== */
(function () {
  "use strict";
  var D = window.SITE_DATA, App = window.App;
  var page = document.body.getAttribute("data-page") || "";
  if (!D || !App || !page) return;

  var IMG = "assets/img/";
  var $ = App.$ || function (s) { return document.querySelector(s); };
  function esc(s) { return App.esc(String(s == null ? "" : s)); }
  function fa(n) { return App.faNum(n); }
  function svg(name, cls) { return '<svg class="ic' + (cls ? " " + cls : "") + '" aria-hidden="true"><use href="#' + name + '"></use></svg>'; }

  /* Jalali short date for article timestamps */
  var fmtJ;
  try { fmtJ = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { year: "numeric", month: "2-digit", day: "2-digit" }); } catch (e) { fmtJ = null; }
  function jDate(ms) {
    try { return fmtJ ? fmtJ.format(new Date(ms)) : new Date(ms).toLocaleDateString("fa-IR"); }
    catch (e) { return ""; }
  }
  function teacherOf(a) {
    var t = a && a.authorSlug ? D.findTeacher(a.authorSlug) : null;
    if (!t) t = { name: a && a.author ? a.author : "تیم سبزلرن", avatar: "av-user.webp", role: "تیم محتوا", slug: "" };
    return t;
  }
  function articleCardHTML(a, i) {
    var t = teacherOf(a);
    return '<article class="article-card reveal">' +
      '<a href="article.html?id=' + i + '" class="cover"><img src="' + IMG + a.cover + '" alt="' + esc(a.title) + '" loading="lazy"></a>' +
      '<a href="article.html?id=' + i + '" class="c-title">' + esc(a.title) + "</a>" +
      '<p class="c-desc">' + esc(a.desc) + "</p>" +
      '<div class="a-meta">' +
        '<div class="t-name"><img src="' + IMG + t.avatar + '" alt="' + esc(t.name) + '"><span>' + esc(t.name) + "</span></div>" +
        '<span class="read-pill">' + svg("i-clock") + esc(a.time) + "</span>" +
      "</div>" +
      '<a href="article.html?id=' + i + '" class="read-btn"><span>مطالعه مقاله</span>' + svg("i-arrow-l") + "</a>" +
    "</article>";
  }

  /* =====================================================
     ARTICLES LIST — filter chips + search
     ===================================================== */
  function initArticles() {
    var grid = $("#art-grid");
    if (!grid) return;
    var chips = $("#art-chips"), search = $("#art-q");
    var cur = "all", q = "";
    var cats = D.articleCats || { all: "همه مقالات" };

    function render() {
      var list = D.articles.map(function (a, i) { return { a: a, i: i }; }).filter(function (x) {
        if (cur !== "all" && x.a.cat !== cur) return false;
        if (q && (x.a.title + " " + x.a.desc).indexOf(q) === -1) return false;
        return true;
      });
      if (!list.length) {
        grid.innerHTML = '<div class="art-empty">' + svg("i-search") + "<b>مقاله‌ای پیدا نشد</b><p>عبارت دیگری جستجو کنید یا فیلتر را روی «همه مقالات» بگذارید.</p></div>";
        return;
      }
      grid.innerHTML = list.map(function (x) { return articleCardHTML(x.a, x.i); }).join("");
    }

    Object.keys(cats).forEach(function (k) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "chip" + (k === "all" ? " is-active" : "");
      b.setAttribute("aria-pressed", k === "all");
      b.textContent = cats[k];
      b.addEventListener("click", function () {
        cur = k;
        chips.querySelectorAll(".chip").forEach(function (c) { c.classList.remove("is-active"); c.setAttribute("aria-pressed", "false"); });
        b.classList.add("is-active"); b.setAttribute("aria-pressed", "true");
        render();
      });
      chips.appendChild(b);
    });

    if (search) {
      search.addEventListener("input", function () {
        q = App.enNum(search.value.trim());
        render();
      });
    }
    render();
  }

  /* =====================================================
     ARTICLE DETAIL — body, author box, share, related
     ===================================================== */
  function initArticle() {
    var wrap = $("#art-body");
    if (!wrap) return;
    var id = parseInt(App.enNum(new URLSearchParams(location.search).get("id") || ""), 10);
    var a = D.findArticle(isNaN(id) ? 0 : id);
    if (!a) { location.replace("articles.html"); return; }

    var t = teacherOf(a);
    document.title = a.title + " — مقالات سبزلرن";

    $("#art-cover").innerHTML = '<img src="' + IMG + a.cover + '" alt="' + esc(a.title) + '">';
    $("#art-title").textContent = a.title;
    $("#art-meta").innerHTML =
      '<span class="am-chip">' + (D.articleCats[a.cat] || "مقاله") + "</span>" +
      '<span class="am-item">' + jDate(a.date) + "</span>" +
      '<span class="am-item">' + svg("i-clock") + esc(a.time) + "</span>";

    /* body sections */
    var html = "";
    (a.body || []).forEach(function (sec) {
      html += "<h2>" + esc(sec.h) + "</h2>";
      (sec.p || []).forEach(function (p) { html += "<p>" + esc(p) + "</p>"; });
    });
    html += '<div class="art-box art-box-info">' + svg("i-bulb") + "<p><b>پیشنهاد سبزلرن:</b> برای تمرین عملی مطالب این مقاله، دوره‌های پروژه‌محور مرتبط در <a href=\"courses.html\">لیست دوره‌های آموزشی</a> را ببینید.</p></div>";
    wrap.innerHTML = html;

    /* author box */
    $("#art-author").innerHTML =
      '<img src="' + IMG + t.avatar + '" alt="' + esc(t.name) + '">' +
      '<div class="ab-info"><b>' + esc(t.name) + "</b><span>" + esc(t.role || "مدرس سبزلرن") + "</span>" +
      '<p>' + esc(t.bio || "از مدرسان پروژه‌محور سبزلرن.") + "</p></div>" +
      (t.slug ? '<a class="btn btn-ghost btn-s" href="teacher.html?slug=' + encodeURIComponent(t.slug) + '">دوره‌های مدرس</a>' : "");

    /* share */
    var copyBtn = $("#art-copy");
    if (copyBtn) copyBtn.addEventListener("click", function () {
      var url = location.href;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () { App.toast("لینک مقاله کپی شد ✓", "success"); });
      } else App.toast("لینک: " + url, "info");
    });
    var tgBtn = $("#art-tg");
    if (tgBtn) tgBtn.addEventListener("click", function () {
      window.open("https://t.me/share/url?url=" + encodeURIComponent(location.href) + "&text=" + encodeURIComponent(a.title), "_blank", "noopener");
    });

    /* related (same category, then latest others) */
    var rel = D.articles.map(function (x, i) { return { a: x, i: i }; })
      .filter(function (x) { return x.i !== id; })
      .sort(function (x, y) { return (x.a.cat === a.cat ? 0 : 1) - (y.a.cat === a.cat ? 0 : 1); })
      .slice(0, 3);
    $("#art-related").innerHTML = rel.map(function (x) { return articleCardHTML(x.a, x.i); }).join("");
  }

  /* =====================================================
     ABOUT — stats + team grid
     ===================================================== */
  function initAbout() {
    var stats = $("#about-stats");
    if (stats) {
      var students = D.courses.reduce(function (s, c) { return s + (c.studentsNum || 0); }, 0);
      var items = [
        [students, "دانشجو در دوره‌ها"], [D.courses.length, "دوره آموزشی"],
        [Object.keys(D.teachers).length, "مدرس حرفه‌ای"], [D.articles.length + "+", "مقاله آموزشی"]
      ];
      stats.innerHTML = items.map(function (it) {
        return '<div class="stat reveal"><b>' + (typeof it[0] === "number" ? fa(it[0]) : it[0]) + "</b><span>" + it[1] + "</span></div>";
      }).join("");
    }
    var team = $("#about-team");
    if (team) {
      team.innerHTML = Object.keys(D.teachers).map(function (k) {
        var t = D.teachers[k];
        var n = D.coursesOfTeacher(k).length;
        return '<a class="team-card reveal" href="teacher.html?slug=' + encodeURIComponent(k) + '">' +
          '<img src="' + IMG + t.avatar + '" alt="' + esc(t.name) + '" loading="lazy">' +
          "<b>" + esc(t.name) + "</b><span>" + esc(t.role) + "</span>" +
          '<span class="team-n">' + fa(n) + " دوره آموزشی</span></a>";
      }).join("");
    }
  }

  /* =====================================================
     CONTACT + TEACH — forms go to /api/contact/
     ===================================================== */
  function bindContactForm(formId, kind, subjectDefault) {
    var form = $(formId);
    if (!form) return;
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = {};
      new FormData(form).forEach(function (val, k) { v[k] = String(val).trim(); });
      var err = form.querySelector(".form-err");
      function fail(msg) { if (err) { err.textContent = msg; err.hidden = false; } App.toast(msg, "error"); }
      if (err) err.hidden = true;
      if (!v.name || v.name.length < 3) return fail("نام و نام خانوادگی را کامل وارد کنید.");
      if (!App.isEmail(v.email || "")) return fail("ایمیل معتبر وارد کنید.");
      if (!v.message || v.message.length < 10) return fail("متن پیام باید حداقل ۱۰ کاراکتر باشد.");

      var btn = form.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      v.kind = kind;
      if (!v.subject) v.subject = subjectDefault;

      function done(res) {
        if (btn) btn.disabled = false;
        if (res && res.ok) {
          form.reset();
          App.toast("پیام شما ثبت شد ✓ تیم ما حداکثر تا ۲۴ ساعت پاسخ می‌دهد.", "success");
        } else {
          fail((res && res.data && res.data.error) || "ثبت پیام ناموفق بود؛ دوباره تلاش کنید.");
        }
      }
      if (App.api && App.api.online()) {
        App.api.contact(v).then(done);
      } else {
        /* offline demo: keep the message locally */
        try {
          var list = JSON.parse(localStorage.getItem("sabz_contact") || "[]");
          list.push({ name: v.name, email: v.email, kind: v.kind, subject: v.subject, message: v.message, at: Date.now() });
          localStorage.setItem("sabz_contact", JSON.stringify(list));
        } catch (err2) { /* storage blocked */ }
        done({ ok: true });
      }
    });
  }

  function initContact() {
    bindContactForm("#contact-form", "support", "پشتیبانی و سوال آموزشی");
    bindContactForm("#teach-form", "teach", "درخواست تدریس");
  }

  /* =====================================================
     FAQ — accordion
     ===================================================== */
  var FAQ = [
    ["خرید و دوره‌ها", [
      ["چطور می‌توانم در دوره‌ها ثبت‌نام کنم؟", "از منوی «دوره های آموزشی» دوره مورد نظر را انتخاب کنید، بعد از مطالعه سرفصل‌ها و معرفی دوره روی «ثبت نام در دوره» بزنید و سفارش را تکمیل کنید. بلافاصله بعد از پرداخت، دوره در بخش «دوره‌های من» پنل کاربری شما اضافه می‌شود.", 0],
      ["دوره‌های رایگان هم دارید؟", "بله؛ دوره‌های پایه مثل HTML، CSS، جاوااسکریپت و NPM کاملاً رایگان‌اند. کافی است وارد حساب کاربری شوید و در صفحه دوره روی «ثبت نام رایگان» بزنید تا دوره برای همیشه به حساب شما اضافه شود.", 0],
      ["به دوره‌ها دسترسی دائمی دارم؟", "بعد از خرید، ویدئوهای دوره به‌صورت دائمی در پنل کاربری شما در دسترس‌اند و آپدیت‌های بعدی دوره هم بدون هزینه اضافه دریافت می‌شوند.", 0],
      ["آموزش‌ها به‌صورت پروژه‌محور است؟", "بله؛ فلسفه سبزلرن «از صفر تا استخدام» است: هر دوره با چند پروژه واقعی همراه است و در پایان می‌توانید نمونه‌کار قابل ارائه به کارفرما بسازید.", 0]
    ]],
    ["پنل کاربری و لایسنس", [
      ["حساب کاربری چطور می‌سازم؟", "روی «ورود | ثبت نام» بزنید، شماره موبایل یا ایمیل خود را وارد کنید و کد تایید را ثبت کنید. می‌توانید بعداً در بخش پروفایل برای حساب خود رمز عبور هم تعیین کنید و با رمز وارد شوید.", 1],
      ["لایسنس دوره چیست؟", "بعد از خرید هر دوره نقدی، یک کد لایسنس اختصاصی در بخش «لایسنس‌های من» پنل کاربری صادر می‌شود. این کد برای فعال‌سازی پشتیبانی دوره و دریافت گواهینامه پایان دوره استفاده می‌شود.", 1],
      ["کیف پول چطور کار می‌کند؟", "در بخش «اشتراک و تراکنش‌ها» می‌توانید کیف پول خود را شارژ کنید و از موجودی آن برای خرید دوره‌ها استفاده کنید؛ تاریخچه شارژ و خریدها در همان صفحه ثبت می‌شود.", 1],
      ["مطالبم بعد از خروج از حساب می‌ماند؟", "دوره‌ها، سفارش‌ها و لایسنس‌های شما به حساب کاربری شما گره خورده‌اند؛ از هر مرورگری با همان حساب وارد شوید، همه‌چیز سر جای خودش است.", 1]
    ]],
    ["پشتیبانی", [
      ["سوال درسی‌ام را از کجا بپرسم؟", "زیر هر ویدئو بخش پرسش و پاسخ وجود دارد؛ سوال خود را با جزئیات خطا و لینک کد مطرح کنید تا مدرس یا پشتیبانی پاسخ دهد. سوالات شما در بخش «سوالات من» پنل کاربری قابل پیگیری است.", 2],
      ["چطور با پشتیبانی صحبت کنم؟", "اگر سوال سریع دارید از بخش تماس با ما پیام بگذارید؛ اگر مشکل دوره یا حساب دارید، از پنل کاربری تیکت پشتیبانی با دپارتمان و اولویت مناسب ثبت کنید. حداکثر زمان پاسخ‌گویی ۲۴ ساعت است.", 2],
      ["اگر دوره برای من مناسب نبود چه کنم؟", "قبل از خرید می‌توانید بخشی از ویدئوهای دوره را به‌صورت رایگان پیش‌نمایش ببینید و سرفصل‌ها را با دقت بخوانید. اگر بعد از خرید سوالی درباره محتوا داشتید، تیم پشتیبانی راهنمایی می‌کند.", 2]
    ]],
    ["تدریس و همکاری", [
      ["چطور مدرس سبزلرن شوم؟", "از صفحه «تماس با ما»، فرم «تدریس در سبزلرن» را با حوزه تخصص و سابقه خود تکمیل کنید. تیم آموزش با شما تماس می‌گیرد و مراحل ضبط آزمایشی را توضیح می‌دهد.", 3],
      ["معیار پذیرش مدرس چیست؟", "تسلط عملی به موضوع، توانایی انتقال روان و پروژه‌محور تدریس، و کیفیت صدا و تصویر مناسب. سابقه تدریس یا نمونه‌کار آموزشی امتیاز مهمی است اما الزام نیست.", 3]
    ]]
  ];

  function initFaq() {
    var wrap = $("#faq-list");
    if (!wrap) return;
    var html = "";
    FAQ.forEach(function (group) {
      html += '<h2 class="faq-g">' + group[0] + "</h2>";
      group[1].forEach(function (qa, i) {
        html += '<div class="faq-item">' +
          '<button type="button" class="faq-q" aria-expanded="false" aria-controls="faqa-' + group[2] + i + '">' +
            "<span>" + esc(qa[0]) + "</span>" + svg("i-chev") +
          "</button>" +
          '<div class="faq-a" id="faqa-' + group[2] + i + '"><p>' + esc(qa[1]) + "</p></div>" +
        "</div>";
      });
    });
    wrap.innerHTML = html;
    wrap.addEventListener("click", function (e) {
      var btn = e.target.closest(".faq-q");
      if (!btn) return;
      var item = btn.parentElement;
      var open = btn.getAttribute("aria-expanded") === "true";
      btn.setAttribute("aria-expanded", String(!open));
      item.classList.toggle("is-open", !open);
    });
  }

  /* ---------- boot ---------- */
  switch (page) {
    case "articles": initArticles(); break;
    case "article": initArticle(); break;
    case "about": initAbout(); break;
    case "contact": initContact(); break;
    case "faq": initFaq(); break;
    case "rules": break; /* static prose */
    case "teachers": initTeachers(); break;
  }

  function initTeachers() {
    var grid = $("#teachers-grid");
    if (!grid) return;
    grid.innerHTML = Object.keys(D.teachers).map(function (k) {
      var t = D.teachers[k];
      var n = D.coursesOfTeacher(k).length;
      var students = t.studentsNum || 0;
      return '<a class="teacher-card reveal" href="teacher.html?slug=' + encodeURIComponent(k) + '">' +
        '<img src="' + IMG + t.avatar + '" alt="' + esc(t.name) + '" loading="lazy">' +
        "<b>" + esc(t.name) + "</b>" +
        '<span class="tc-role">' + esc(t.role) + "</span>" +
        '<div class="tc-meta"><span>' + svg("i-user") + fa(students) + " دانشجو</span><span>" + svg("i-book") + fa(n) + " دوره</span></div>" +
        '<span class="tc-link">مشاهده پروفایل ' + svg("i-arrow-l") + "</span>" +
      "</a>";
    }).join("");
  }
})();
