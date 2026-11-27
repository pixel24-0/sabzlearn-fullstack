/* =====================================================
   SabzLearn Clone — Course Detail Page Logic (v3)
   URL: course.html?id=alpine
   ===================================================== */
(function () {
  "use strict";

  var D = window.SITE_DATA;
  var IMG = "assets/img/";
  var params = new URLSearchParams(location.search);
  var course = D.findCourse(params.get("id"));

  var heroBox = document.getElementById("course-hero");
  var barBox = document.getElementById("info-bar");
  var bodyBox = document.getElementById("course-body");
  var sideBox = document.getElementById("course-side");
  var relatedGrid = document.getElementById("related-grid");
  var relatedSec = document.getElementById("related-sec");

  /* ---------- not found ---------- */
  if (!course) {
    document.title = "دوره پیدا نشد — سبزلرن";
    document.getElementById("crumb").classList.add("is-hidden");
    heroBox.innerHTML =
      '<div class="empty-cart">' +
        '<div class="ec-icon"><svg class="ic"><use href="#i-alert"/></svg></div>' +
        "<h3>دوره مورد نظر پیدا نشد!</h3>" +
        "<p>لینک اشتباهه یا این دوره حذف شده؛ از میان محصولات آموزشی سبزلرن انتخاب کن.</p>" +
        '<a href="courses.html" class="auth-submit">مشاهده همه دوره‌ها</a>' +
      "</div>";
    barBox.remove();
    bodyBox.remove();
    sideBox.remove();
    relatedSec.remove();
    return;
  }

  document.title = course.title + " — سبزلرن";

  /* breadcrumb category */
  var cat = D.findCat(course.cat);
  document.getElementById("crumb-cat").textContent = cat ? cat.name : course.title;

  function svg(name) {
    return '<svg class="ic" aria-hidden="true"><use href="#' + name + '"></use></svg>';
  }

  /* =====================================================
     HERO: title + cover
     ===================================================== */
  var owned = App.ownsCourse(course.id);
  heroBox.innerHTML =
    '<div class="ch-copy">' +
      '<h1 class="ch-title">' + course.title + "</h1>" +
      '<p class="ch-desc">' + course.desc.replace(/\.\.\.$/, "") + ".</p>" +
      '<div class="ch-tags">' +
        '<span class="ch-tag">' + svg("i-book") + (cat ? cat.name : "") + "</span>" +
        '<span class="ch-tag">' + svg("i-star") + "امتیاز " + course.rate + "</span>" +
        '<span class="ch-tag">' + svg("i-grid") + "سطح: " + course.level + "</span>" +
        '<span class="ch-tag">' + svg("i-clock") + "بروزرسانی: " + course.updated + "</span>" +
      "</div>" +
    "</div>" +
    '<div class="ch-media">' +
      '<img src="' + (course.cover && course.cover.indexOf("/") === 0 ? course.cover : IMG + course.cover) + '" alt="' + course.title + '">' +
      '<button type="button" class="ch-play" id="play-btn" aria-label="مشاهده ویدیو معرفی">' + svg("i-play") + "</button>" +
    "</div>";

  document.getElementById("play-btn").addEventListener("click", function () {
    App.toast(owned ? "نسخه دمو — پخش ویدیو در دسترس نیست" : "ویدیو معرفی دوره — در نسخه دمو پخش نمی‌شه", "info");
  });

  /* ---------- like (login required, persisted per account) ---------- */
  function likeKey() { return "sabz_like_" + course.id; }
  /* the value stores the account uid so likes never leak between users
     sharing one browser (the dashboard's favourites tab reads the same key) */
  function likedByMe() { return App.auth.isAuthed() && localStorage.getItem(likeKey()) === App.auth.uid(); }
  function likeCount() {
    var delta = likedByMe() ? 1 : 0;
    return (course.likesNum !== undefined ? course.likesNum : course.likes) + delta;
  }

  barBox.innerHTML =
    '<div class="ib-stats">' +
      '<div class="ib-item"><img src="' + IMG + course.avatar + '" alt="' + course.teacher + '" loading="lazy" decoding="async"><div><span>مدرس دوره</span><b>' + course.teacher + "</b></div></div>" +
      '<div class="ib-item">' + svg("i-clock") + "<div><span>مدت زمان دوره</span><b>" + course.hours + " ساعت</b></div></div>" +
      '<div class="ib-item">' + svg("i-grid") + "<div><span>تعداد فصل</span><b>" + course.chapters + " فصل</b></div></div>" +
      '<div class="ib-item">' + svg("i-play") + "<div><span>تعداد ویدیو</span><b>" + course.videos + " ویدیو</b></div></div>" +
      '<div class="ib-item">' + svg("i-user") + "<div><span>دانشجوها</span><b>" + course.students + " نفر</b></div></div>" +
      '<div class="ib-item">' + svg("i-check") + "<div><span>وضعیت دوره</span><b>" + (course.status === "تکمیل شده" ? '<i class="is-green">تکمیل شده</i>' : '<i class="is-orange">' + course.status + "</i>") + "</b></div></div>" +
      '<div class="ib-item">' + svg("i-book") + "<div><span>نحوه مشاهده</span><b>آنلاین / موبایل</b></div></div>" +
      '<div class="ib-item">' + svg("i-clock") + "<div><span>آخرین بروزرسانی</span><b>" + course.updated + "</b></div></div>" +
    "</div>" +
    '<button type="button" class="like-btn' + (likedByMe() ? " is-liked" : "") + '" id="like-btn">' +
      svg(likedByMe() ? "i-heart-f" : "i-heart") + "<span>" + App.faNum(likeCount()) + "</span>" +
    "</button>";

  document.getElementById("like-btn").addEventListener("click", function () {
    if (!App.auth.isAuthed()) {
      App.toast("برای پسندیدن دوره، اول وارد حسابت شو", "info");
      setTimeout(function () { location.href = "login.html?next=" + encodeURIComponent("course.html?id=" + course.id); }, 900);
      return;
    }
    var btn = this;
    /* server-backed when the backend is running, localStorage otherwise */
    function applyLike(liked) {
      if (liked) {
        localStorage.setItem(likeKey(), App.auth.uid());
        btn.classList.add("is-liked");
        btn.querySelector("svg").outerHTML = svg("i-heart-f");
        App.toast("دوره رو پسندیدی ❤", "success");
      } else {
        localStorage.removeItem(likeKey());
        btn.classList.remove("is-liked");
        btn.querySelector("svg").outerHTML = svg("i-heart");
        App.toast("لایک رو برداشتی", "info");
      }
      btn.querySelector("span").textContent = App.faNum(likeCount());
    }
    var nowLiked = !likedByMe();
    applyLike(nowLiked);
    if (App.api) App.api.setLike(course.id, nowLiked);
  });

  /* =====================================================
     BODY: description / sessions / reqs / support / comments
     ===================================================== */
  var learnHtml = course.learn.map(function (l) { return "<li>" + svg("i-check") + "<span>" + l + "</span></li>"; }).join("");

  function sessionRow(s, i) {
    var unlocked = s.free || owned;
    return (
      '<div class="ses-row' + (unlocked ? " is-free" : "") + '" data-i="' + i + '" role="button" tabindex="0">' +
        '<span class="ses-num">' + App.faNum(i + 1) + "</span>" +
        '<span class="ses-title">' + s.t + "</span>" +
        (unlocked
          ? '<span class="ses-free">پیش‌نمایش رایگان</span>'
          : '<span class="ses-lock">' + svg("i-lock") + "</span>") +
        '<span class="ses-time" dir="ltr">' + s.time + "</span>" +
      "</div>"
    );
  }

  var sessionsHtml =
    '<section class="c-block" id="sessions">' +
      "<h3 class=\"cb-title\">" + svg("i-play") + "سرفصل های دوره</h3>" +
      '<div class="ses-head"><span>' + svg("i-book") + App.faNum(course.sessions.length) + " جلسه</span><span>" + svg("i-clock") + "مجموع: " + course.hours + " ساعت آموزش</span></div>" +
      '<div class="ses-list">' + course.sessions.map(sessionRow).join("") + "</div>" +
    "</section>";

  bodyBox.innerHTML =
    '<section class="c-block" id="desc">' +
      "<h3 class=\"cb-title\">" + svg("i-book") + "توضیحات دوره</h3>" +
      '<p class="cb-text">' + course.longDesc + "</p>" +
      '<h4 class="cb-sub">با یادگیری این دوره چه چیزایی تو دستت میاد؟</h4>' +
      '<ul class="learn-list">' + learnHtml + "</ul>" +
    "</section>" +
    sessionsHtml +
    '<section class="c-block" id="reqs">' +
      "<h3 class=\"cb-title\">" + svg("i-alert") + "پیش نیازهای دوره</h3>" +
      '<ul class="req-list">' +
        course.reqs.map(function (r) { return "<li>" + svg("i-check") + "<span>" + r + "</span></li>"; }).join("") +
      "</ul>" +
    "</section>" +
    '<section class="c-block support-box" id="support">' +
      "<h3 class=\"cb-title\">" + svg("i-head") + "پشتیبانی دوره</h3>" +
      '<p class="cb-text">' + D.support + "</p>" +
    "</section>" +
    '<section class="c-block" id="comments">' +
      "<h3 class=\"cb-title\">" + svg("i-edit") + "نظرات دانشجویان</h3>" +
      '<div id="comment-form-slot"></div>' +
      '<div class="comments-list" id="comments-list"></div>' +
    "</section>";

  /* session click behavior */
  bodyBox.querySelectorAll(".ses-row").forEach(function (row) {
    function onClick() {
      var s = course.sessions[+row.getAttribute("data-i")];
      if (s.free || owned) App.toast("«" + s.t + "» — پخش ویدیو در نسخه دمو در دسترس نیست", "info");
      else {
        App.toast("برای مشاهده این جلسه باید دوره رو خریداری کنی", "error");
        sideBox.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
    row.addEventListener("click", onClick);
    row.addEventListener("keydown", function (e) { if (e.key === "Enter") onClick(); });
  });

  /* =====================================================
     COMMENTS (login required) — server-backed when Django is up
     ===================================================== */
  var cKey = "sabz_comments_" + course.id;
  function myComments() {
    try { return JSON.parse(localStorage.getItem(cKey)) || []; } catch (e) { return []; }
  }
  function seedComments() { return D.seedComments[course.id] || []; }

  function renderComments() {
    var list = document.getElementById("comments-list");
    var mine = myComments();
    /* offline: user's own comments first, then seeded demo reviews.
       online: the server list already contains seeds + user comments. */
    var all = (App.api && App.api.online()) ? mine : mine.concat(seedComments());

    if (!all.length) {
      list.innerHTML = '<p class="cb-text is-muted">هنوز نظری برای این دوره ثبت نشده؛ اولین نفر باش!</p>';
    } else {
      list.innerHTML = all.map(function (cm) {
        var initial = (cm.name || "م").trim().charAt(0);
        return (
          '<div class="comment">' +
            '<span class="cm-avatar">' + App.esc(initial) + "</span>" +
            '<div class="cm-body">' +
              '<div class="cm-head"><b>' + App.esc(cm.name) + '</b><span class="cm-date">' + App.esc(cm.at) + "</span></div>" +
              '<p class="cm-text">' + App.esc(cm.text) + "</p>" +
            "</div>" +
          "</div>"
        );
      }).join("");
    }

    /* form (login required) */
    var slot = document.getElementById("comment-form-slot");
    if (!App.auth.isAuthed()) {
      slot.innerHTML =
        '<div class="login-note">' +
          svg("i-info") +
          "<span>برای ثبت نظر باید وارد حساب کاربری بشی.</span>" +
          '<a href="login.html?next=' + encodeURIComponent("course.html?id=" + course.id) + '" class="ln-link">ورود | ثبت نام</a>' +
        "</div>";
    } else {
      var u = App.auth.user();
      slot.innerHTML =
        '<form class="comment-form" id="comment-form">' +
          '<div class="cf-head"><span class="cm-avatar">' + u.name.trim().charAt(0) + "</span><b>" + u.name + "</b></div>" +
          '<textarea id="comment-input" rows="3" placeholder="نظرت درباره این دوره چیه؟" maxlength="400" aria-label="متن نظر"></textarea>' +
          '<p class="field-error" id="comment-error">متن نظر حداقل باید ۵ حرف باشه.</p>' +
          '<button type="submit" class="auth-submit cf-btn">ثبت نظر</button>' +
        "</form>";

      document.getElementById("comment-form").addEventListener("submit", function (e) {
        e.preventDefault();
        var input = document.getElementById("comment-input");
        var txt = input.value.trim();
        if (txt.length < 5) {
          document.getElementById("comment-error").classList.add("is-show");
          input.classList.add("is-err");
          return;
        }
        if (App.api && App.api.online()) {
          var btn = this.querySelector(".cf-btn");
          btn.disabled = true;
          App.api.addComment(course.id, txt).then(function (res) {
            btn.disabled = false;
            if (res.ok) {
              App.toast("نظرت ثبت شد؛ ممنون از همراهیت ✓", "success");
              renderComments();
            } else {
              App.toast((res.data && res.data.error) || "ثبت نظر ناموفق بود.", "error");
            }
          });
          return;
        }
        var comments = myComments();
        comments.unshift({ name: u.name, at: "همین حالا", text: txt });
        localStorage.setItem(cKey, JSON.stringify(comments));
        App.toast("نظرت ثبت شد؛ ممنون از همراهیت ✓", "success");
        renderComments();
      });
    }
  }
  renderComments();
  /* fresh comments (seeds + user) arrive from the server */
  App.on("comments:change", function (d) { if (!d || d.course === course.id) renderComments(); });
  if (App.api && App.api.online()) App.api.loadComments(course.id);

  /* =====================================================
     SIDEBAR: price card + teacher card + share
     ===================================================== */
  var priceCard;
  if (owned) {
    priceCard =
      '<div class="price-card">' +
        '<div class="pc-owned">' + svg("i-chk") + "این دوره در دسترس شماست!</div>" +
        '<p class="pc-note">از بخش «دوره‌های من» توی حساب کاربریت می‌تونی به همه جلسات دسترسی داشته باشی.</p>' +
        '<a href="account.html#courses" class="auth-submit is-block">مشاهده دوره‌های من</a>' +
      "</div>";
  } else if (course.free) {
    priceCard =
      '<div class="price-card">' +
        '<div class="pc-price"><b class="is-free">رایگان!</b></div>' +
        '<s class="pc-old">' + App.money(course.oldPriceNum) + " تومان</s>" +
        '<button type="button" class="auth-submit is-block" id="free-enroll">ثبت نام رایگان دوره</button>' +
        '<ul class="pc-meta">' +
          "<li>" + svg("i-check") + "دسترسی بدون محدودیت زمانی</li>" +
          "<li>" + svg("i-check") + "گواهینامه پایان دوره</li>" +
          "<li>" + svg("i-check") + "پشتیبانی مستمر</li>" +
        "</ul>" +
      "</div>";
  } else {
    priceCard =
      '<div class="price-card">' +
        '<div class="pc-price"><b>' + App.money(course.priceNum) + " <small>تومان</small></b></div>" +
        '<div class="pc-off"><s>' + App.money(course.oldPriceNum) + ' تومان</s><span class="pill-off">' + course.off + " تخفیف</span></div>" +
        '<button type="button" class="auth-submit is-block" id="buy-btn">' +
          '<svg class="ic"><use href="#i-cart"/></svg>افزودن به سبد خرید' +
        "</button>" +
        '<button type="button" class="pc-buynow" id="buynow-btn">خرید سریع و پرداخت</button>' +
        '<ul class="pc-meta">' +
          "<li>" + svg("i-check") + "دسترسی بدون محدودیت زمانی</li>" +
          "<li>" + svg("i-check") + "گواهینامه پایان دوره</li>" +
          "<li>" + svg("i-check") + "پشتیبانی مستمر و پاسخ سوالات</li>" +
          "<li>" + svg("i-check") + "ضمانت بازگشت وجه تا ۷ روز</li>" +
        "</ul>" +
      "</div>";
  }

  var teacher = D.findTeacher(course.teacherSlug);
  var courseUrl = location.origin + location.pathname + "?id=" + course.id;
  var shareRow =
    '<div class="share-row">' +
      '<span class="share-t">' + svg("i-share") + "اشتراک گذاری:</span>" +
      '<a href="#" class="share-ic" data-copy="' + courseUrl + '" data-demo="لینک دوره کپی نشد؛ آدرس صفحه را دستی کپی کنید" aria-label="کپی لینک دوره">' + svg("i-share") + "</a>" +
      '<a href="https://t.me/share/url?url=' + encodeURIComponent(courseUrl) + '" target="_blank" rel="noopener" class="share-ic" aria-label="اشتراک گذاری در تلگرام">' + svg("i-tg") + "</a>" +
      '<a href="https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(courseUrl) + '" target="_blank" rel="noopener" class="share-ic" aria-label="اشتراک گذاری در لینکدین">' + svg("i-in") + "</a>" +
    "</div>";

  sideBox.innerHTML =
    priceCard +
    '<div class="teacher-card">' +
      '<div class="tc-head">' +
        '<img src="' + IMG + teacher.avatar + '" alt="' + teacher.name + '" loading="lazy" decoding="async">' +
        "<div><b>" + teacher.name + "</b><span>" + teacher.role + "</span></div>" +
      "</div>" +
      '<p class="tc-bio">' + teacher.bio + "</p>" +
      '<a href="teacher.html?t=' + teacher.slug + '" class="tc-btn">مشاهده صفحه مدرس' + svg("i-arrow-l") + "</a>" +
    "</div>" +
    shareRow;

  /* add-to-cart handlers */
  var buyBtn = document.getElementById("buy-btn");
  if (buyBtn) {
    if (App.cart.has(course.id)) buyBtn.innerHTML = '<svg class="ic"><use href="#i-cart"/></svg>مشاهده سبد خرید';
    buyBtn.addEventListener("click", function () {
      if (App.cart.has(course.id)) { location.href = "cart.html"; return; }
      var added = App.cart.add({
        id: course.id, title: course.title, cover: course.cover, teacher: course.teacher, avatar: course.avatar,
        price: course.price, priceNum: course.priceNum, oldPriceNum: course.oldPriceNum, off: course.off, free: !!course.free
      });
      if (added) App.toast("به سبد خرید اضافه شد ✓", "success");
      buyBtn.innerHTML = '<svg class="ic"><use href="#i-cart"/></svg>مشاهده سبد خرید';
    });
  }

  /* free course: enroll directly (no cart / payment) */
  function markOwnedUI() {
    owned = true;
    var pc = sideBox.querySelector(".price-card");
    if (pc) {
      pc.innerHTML =
        '<div class="pc-owned">' + svg("i-chk") + "این دوره در دسترس شماست!</div>" +
        '<p class="pc-note">از بخش «دوره‌های من» توی حساب کاربریت می‌تونی به همه جلسات دسترسی داشته باشی.</p>' +
        '<a href="account.html#courses" class="auth-submit is-block">مشاهده دوره‌های من</a>';
    }
    /* unlock every session row in place */
    bodyBox.querySelectorAll(".ses-row").forEach(function (row) {
      if (row.classList.contains("is-free")) return;
      row.classList.add("is-free");
      var lock = row.querySelector(".ses-lock");
      if (lock) lock.outerHTML = '<span class="ses-free">قابل مشاهده</span>';
    });
  }
  var freeBtn = document.getElementById("free-enroll");
  if (freeBtn) {
    freeBtn.addEventListener("click", function () {
      if (!App.auth.isAuthed()) {
        App.toast("برای ثبت‌نام رایگان، اول وارد حسابت شو", "info");
        setTimeout(function () { location.href = "login.html?next=" + encodeURIComponent("course.html?id=" + course.id); }, 900);
        return;
      }
      if (App.api && App.api.online()) {
        freeBtn.disabled = true;
        App.api.enrollFree(course.id).then(function (res) {
          freeBtn.disabled = false;
          if (res.ok) {
            markOwnedUI();
            App.toast("ثبت‌نام رایگان انجام شد؛ دوره به «دوره‌های من» اضافه شد ✓", "success");
          } else {
            App.toast((res.data && res.data.error) || "ثبت‌نام ناموفق بود.", "error");
            if (res.status === 400) markOwnedUI();  /* already owned server-side */
          }
        });
        return;
      }
      var orderCode = "SBZ-" + Math.floor(10000 + Math.random() * 89999);
      App.cart.saveOrder({
        code: orderCode,
        at: Date.now(),
        items: [{
          id: course.id, title: course.title, cover: course.cover, teacher: course.teacher, avatar: course.avatar,
          price: course.price, priceNum: 0, oldPriceNum: course.oldPriceNum, off: course.off, free: true
        }],
        total: 0,
        discount: 0
      });
      markOwnedUI();
      App.toast("ثبت‌نام رایگان انجام شد؛ دوره به «دوره‌های من» اضافه شد ✓", "success");
    });
  }
  var buynowBtn = document.getElementById("buynow-btn");
  if (buynowBtn) {
    buynowBtn.addEventListener("click", function () {
      if (!App.cart.has(course.id)) {
        App.cart.add({
          id: course.id, title: course.title, cover: course.cover, teacher: course.teacher, avatar: course.avatar,
          price: course.price, priceNum: course.priceNum, oldPriceNum: course.oldPriceNum, off: course.off, free: !!course.free
        });
      }
      location.href = "cart.html";
    });
  }

  /* =====================================================
     RELATED COURSES
     ===================================================== */
  var related = D.courses.filter(function (c) { return c.cat === course.cat && c.id !== course.id; });
  if (related.length < 4) {
    D.courses.forEach(function (c) {
      if (related.length >= 4) return;
      if (c.id !== course.id && related.indexOf(c) < 0) related.push(c);
    });
  }
  relatedSec.classList.toggle("is-hidden", related.length === 0);
  related.slice(0, 4).forEach(function (c) {
    relatedGrid.appendChild(App.courseCard(c, { linkTeacher: false }));
  });

  /* when the server confirms a purchase (e.g. finished checkout in another
     tab) update the buy box + session locks without a reload */
  App.on("orders:change", function () {
    if (!owned && App.ownsCourse(course.id)) markOwnedUI();
  });
})();
