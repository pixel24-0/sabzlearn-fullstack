/* =====================================================
   SabzLearn Clone — Shared Layout (v3)
   Injects: header (mega menu) + mobile menu + footer on every site page.
   Requires: body[data-layout="site"][data-page="..."]
   Load order: icons.js -> data.js -> app.js -> layout.js -> page script
   ===================================================== */
(function () {
  "use strict";
  var body = document.body;
  if (!body || body.getAttribute("data-layout") !== "site") return;

  var D = window.SITE_DATA;
  var App = window.App;
  var page = body.getAttribute("data-page") || "";

  function svg(name, cls) {
    return '<svg class="ic' + (cls ? " " + cls : "") + '" aria-hidden="true"><use href="#' + name + '"></use></svg>';
  }

  /* skip-to-content link (keyboard a11y) */
  var skip = document.createElement("a");
  skip.href = "#main";
  skip.className = "skip-link";
  skip.textContent = "پرش به محتوای اصلی";
  body.insertBefore(skip, body.firstChild);
  var mainEl = document.querySelector("main");
  if (mainEl && !mainEl.id) mainEl.id = "main";

  /* =====================================================
     2) MEGA MENU (courses dropdown, like sabzlearn.ir)
        Right column: category rows (green icon chip + name +
        left chevron). Left column: gray card with the real
        course list of the active category + "all courses" link.
     ===================================================== */
  function megaItem(cat, idx) {
    return (
      '<a href="courses.html?cat=' + cat.slug + '" class="mega-cat' + (idx === 0 ? " is-active" : "") +
      '" data-cat="' + cat.slug + '">' +
        '<span class="mega-ic">' + svg(cat.mic || "i-book") + "</span>" +
        '<span class="mega-t">' + cat.name + "</span>" +
        svg("i-chev-l", "mega-chev") +
      "</a>"
    );
  }

  function megaSub(cat) {
    var list = D.coursesOfCat(cat.slug).slice().sort(function (a, b) { return b.studentsNum - a.studentsNum; });
    var max = 8;
    var html = '<div class="mega-sub-head"><b>' + cat.name + "</b>" +
      '<span class="mega-count">' + App.faNum(list.length) + " دوره</span></div>";
    html += '<div class="mega-sub-list">';
    if (list.length) {
      list.slice(0, max).forEach(function (c) {
        html += '<a href="course.html?id=' + c.id + '" title="' + c.title + '" class="mega-course">' +
          '<img src="assets/img/' + c.cover + '" alt="" width="56" height="32" loading="lazy" decoding="async">' +
          '<span class="mc-body"><span class="mc-t" dir="auto">' + (c.short || c.title) + "</span>" +
          '<span class="mc-meta"><span>' + (c.students || "") + "</span> دانشجو</span></span>" +
          '<svg class="ic mc-go" aria-hidden="true"><use href="#i-arrow-l"/></svg></a>';
      });
    } else {
      (cat.sub || []).forEach(function (t) {
        html += '<a href="courses.html?cat=' + cat.slug + "&q=" + encodeURIComponent(t) + '" class="mega-course">' +
          '<span class="mc-thumb"><svg class="ic" aria-hidden="true"><use href="#i-book"/></svg></span>' +
          '<span class="mc-body"><span class="mc-t" dir="auto">' + t + "</span></span>" +
          '<svg class="ic mc-go" aria-hidden="true"><use href="#i-arrow-l"/></svg></a>';
      });
    }
    html += "</div>";
    html +=
      '<a href="courses.html?cat=' + cat.slug + '" class="mega-all">همه دوره‌های ' + cat.name +
      svg("i-arrow-l") + "</a>";
    return html;
  }

  var mega =
    '<div class="drop mega" id="mega">' +
      '<div class="mega-cats">' + D.cats.map(megaItem).join("") + "</div>" +
      '<div class="mega-sub" id="mega-sub">' + megaSub(D.cats[0]) + "</div>" +
    "</div>";

  /* =====================================================
     3) HEADER
     ===================================================== */
  function navLink(href, label, targetPage, extra) {
    var active = page === targetPage ? " is-active" : "";
    return '<a href="' + href + '" class="nav-a' + active + '"' + (extra || "") + ">" + label + "</a>";
  }

  var header = document.createElement("header");
  header.className = "site-header";
  header.id = "site-header";
  header.innerHTML =
    '<div class="container navbar">' +
      '<a href="index.html" class="brand" aria-label="سبزلرن — صفحه اصلی"><img src="assets/img/logo.webp" alt="سبزلرن" width="131" height="49"></a>' +
      '<nav class="main-nav" aria-label="منوی اصلی">' +
        "<ul>" +
          '<li class="has-drop">' +
            navLink("courses.html", "دوره های آموزشی", "courses") + svg("i-chev") +
            mega +
          "</li>" +
          navLink("courses.html?free=1", "شروع برنامه‌نویسی", "start") +
          navLink("articles.html", "مقالات", "articles") +
          navLink("teachers.html", "مدرسین", "teachers") +
          navLink("about.html", "درباره ما", "about") +
        "</ul>" +
      "</nav>" +
      '<div class="nav-actions">' +
        '<a href="cart.html" class="cart-btn" aria-label="سبد خرید">' + svg("i-cart") + '<span class="cart-badge">۰</span></a>' +
        '<div class="js-auth"></div>' +
        '<button type="button" class="burger" id="burger" aria-label="منو" aria-expanded="false" aria-controls="mobile-menu"><span></span><span></span><span></span></button>' +
      "</div>" +
    "</div>" +
    '<div class="mobile-menu" id="mobile-menu">' +
      "<ul>" +
        '<li><a href="courses.html">دوره های آموزشی</a></li>' +
        '<li><a href="courses.html?free=1">شروع برنامه‌نویسی</a></li>' +
        '<li><a href="articles.html">مقالات</a></li>' +
        '<li><a href="teachers.html">مدرسین</a></li>' +
        '<li><a href="about.html">درباره ما</a></li>' +
        '<li><a href="contact.html">تماس با ما</a></li>' +
        '<li><a href="account.html">پنل کاربری</a></li>' +
      "</ul>" +
      '<div class="mm-cats">' +
        '<div class="mm-cats-t">دسته بندی دوره ها</div>' +
        '<div class="mm-cats-grid">' +
          D.cats.map(function (c) {
            var n = D.coursesOfCat(c.slug).length;
            return '<a href="courses.html?cat=' + c.slug + '" class="mm-cat">' +
              '<span class="mega-ic">' + svg(c.mic || "i-book") + "</span>" +
              '<span class="mmc-body"><span class="mmc-name" dir="auto">' + c.name + "</span>" +
              '<span class="mmc-n">' + App.faNum(n) + " دوره</span></span></a>";
          }).join("") +
        "</div>" +
      "</div>" +
    "</div>";

  body.insertBefore(header, body.firstChild);

  /* mega menu hover: fill sub panel + active state */
  var megaBox = document.getElementById("mega");
  var megaSubBox = document.getElementById("mega-sub");
  if (megaBox && megaSubBox) {
    Array.prototype.forEach.call(megaBox.querySelectorAll(".mega-cat"), function (a) {
      var slug = a.getAttribute("data-cat");
      var cat = D.findCat(slug);
      function activate() {
        megaBox.querySelectorAll(".mega-cat").forEach(function (n) { n.classList.remove("is-active"); });
        a.classList.add("is-active");
        megaSubBox.innerHTML = megaSub(cat);
      }
      a.addEventListener("mouseenter", activate);
      a.addEventListener("focus", activate);
    });
  }

  /* =====================================================
     4) FOOTER
     ===================================================== */
  var footer = document.createElement("footer");
  footer.className = "footer-sec";
  footer.innerHTML =
    '<div class="container footer-wrap">' +
      '<div class="footer-deco"></div>' +
      '<div class="site-footer">' +
        '<div class="f-grid">' +
          '<div class="f-col">' +
            "<h5>درباره ما</h5>" +
            "<p>شروع هرچیزی سخته، ولی وقتی مسیر درستی رو انتخاب کنی راحت و بدون استرس می‌تونی از مسیر لذت ببری. ما در سبزلرن، توی سفر به دنیای برنامه نویسی کنارت هستیم تا باهم رشد کنیم و از نتیجه زحمات مون لذت ببریم.</p>" +
          "</div>" +
          '<div class="f-col">' +
            "<h5>لینک های مفید</h5>" +
            '<ul class="f-links">' +
              '<li><a href="rules.html">قوانین مقررات</a></li>' +
              '<li><a href="faq.html">سوالات متداول</a></li>' +
              '<li><a href="account.html#tickets">تیکت پشتیبانی</a></li>' +
              '<li><a href="about.html">درباره ما</a></li>' +
              '<li><a href="contact.html">تماس با ما</a></li>' +
              '<li><a href="contact.html#teach">تدریس در سبزلرن</a></li>' +
            "</ul>" +
          "</div>" +
          '<div class="f-col">' +
            "<h5>دوره های پیشنهادی</h5>" +
            '<ul class="f-links">' +
              '<li><a href="course.html?id=css-free">آموزش Css</a></li>' +
              '<li><a href="course.html?id=html-free">آموزش Html</a></li>' +
              '<li><a href="course.html?id=sokoo">آموزش جاوااسکریپت</a></li>' +
              '<li><a href="course.html?id=fastapi">آموزش پایتون</a></li>' +
            "</ul>" +
          "</div>" +
          '<div class="f-col">' +
            "<h5>ارتباط با ما</h5>" +
            '<div class="f-contact">' +
              '<div class="f-crow"><span>پشتیبان تلگرام</span><a href="https://t.me/sabzlearn_support" target="_blank" rel="noopener" dir="ltr">@sabzlearn_support</a></div>' +
              '<div class="f-crow"><span>ایمیل</span><a href="mailto:info@sabzlearn.ir" dir="ltr">info@sabzlearn.ir</a></div>' +
            "</div>" +
            '<div class="f-social-t">شبکه های اجتماعی</div>' +
            '<div class="f-socials">' +
              '<a href="#" class="tg" data-demo="کانال تلگرام سبزلرن" aria-label="تلگرام">' + svg("i-tg", "ic-f") + "</a>" +
              '<a href="#" data-demo="صفحه اینستاگرام سبزلرن" aria-label="اینستاگرام">' + svg("i-ig") + "</a>" +
              '<a href="#" class="ic-f-x" data-demo="صفحه لینکدین سبزلرن" aria-label="لینکدین">' + svg("i-in", "ic-f") + "</a>" +
            "</div>" +
          "</div>" +
        "</div>" +
        '<div class="f-copy">' +
          '<div class="rights"><span class="copy-mark" aria-hidden="true">©</span>کلیه حقوق مادی و معنوی سایت برای <a href="index.html" class="g">سبزلرن</a> محفوظ است.</div>' +
          '<div class="built">Built pixel by pixel by Hamidreza <span class="heart">♥</span></div>' +
        "</div>" +
      "</div>" +
    "</div>";
  body.appendChild(footer);

  /* demo links -> friendly toast (no dead ends); data-copy anchors really copy */
  document.addEventListener("click", function (e) {
    var a = e.target.closest ? e.target.closest("[data-demo]") : null;
    if (!a) return;
    e.preventDefault();
    if (a.hasAttribute("data-copy") && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(a.getAttribute("data-copy")).then(
        function () { if (App && App.toast) App.toast("لینک کپی شد ✓", "success"); },
        function () { if (App && App.toast) App.toast(a.getAttribute("data-demo"), "info"); }
      );
      return;
    }
    if (App && App.toast) App.toast(a.getAttribute("data-demo"), "info");
  });

  /* =====================================================
     5) NAV BEHAVIOR (burger + sticky shadow + search)
     ===================================================== */
  var burger = document.getElementById("burger");
  var mobile = document.getElementById("mobile-menu");
  if (burger && mobile) {
    function closeMobile() {
      burger.classList.remove("is-open");
      mobile.classList.remove("is-open");
      burger.setAttribute("aria-expanded", "false");
      document.body.classList.remove("mm-lock");
    }
    burger.addEventListener("click", function () {
      var open = burger.classList.toggle("is-open");
      mobile.classList.toggle("is-open", open);
      burger.setAttribute("aria-expanded", open ? "true" : "false");
      document.body.classList.toggle("mm-lock", open);
    });
    mobile.addEventListener("click", function (e) {
      if (e.target.tagName === "A") closeMobile();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && mobile.classList.contains("is-open")) {
        closeMobile();
        burger.focus();
      }
    });
    document.addEventListener("click", function (e) {
      if (mobile.classList.contains("is-open") && !mobile.contains(e.target) && !burger.contains(e.target)) closeMobile();
    });
  }
  var headerEl = document.getElementById("site-header");
  window.addEventListener("scroll", function () {
    if (window.scrollY > 8) headerEl.classList.add("is-stuck");
    else headerEl.classList.remove("is-stuck");
  }, { passive: true });

  /* back-to-top: appears after 600px scroll, bottom-left corner (RTL far edge) */
  var btt = document.createElement("button");
  btt.type = "button";
  btt.className = "back-top";
  btt.id = "back-top";
  btt.setAttribute("aria-label", "بازگشت به بالای صفحه");
  btt.innerHTML = '<svg class="ic" aria-hidden="true"><use href="#i-chev"/></svg>';
  document.body.appendChild(btt);
  var syncBtt = function () { btt.classList.toggle("is-show", window.scrollY > 600); };
  window.addEventListener("scroll", syncBtt, { passive: true });
  syncBtt();
  btt.addEventListener("click", function () {
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  });

  /* expose tiny helpers for page scripts */
  window.SITE_LAYOUT = {
    svg: svg,
    toastDemo: function (msg) { if (App && App.toast) App.toast(msg, "info"); }
  };
})();
