/* =====================================================
   SabzLearn Clone — Teacher Page Logic (v3)
   URL: teacher.html?t=hamidreza
   ===================================================== */
(function () {
  "use strict";

  var D = window.SITE_DATA;
  var IMG = "assets/img/";
  var params = new URLSearchParams(location.search);
  var slug = params.get("t") || params.get("slug"); /* t= (legacy) | slug= (teachers list) */
  var teacher = D.findTeacher(slug);

  function svg(name) {
    return '<svg class="ic" aria-hidden="true"><use href="#' + name + '"></use></svg>';
  }

  if (!teacher) {
    document.getElementById("teacher-side").innerHTML =
      '<div class="empty-cart">' +
        '<div class="ec-icon"><svg class="ic"><use href="#i-alert"/></svg></div>' +
        "<h3>مدرس مورد نظر پیدا نشد!</h3>" +
        '<a href="courses.html" class="auth-submit">مشاهده دوره‌ها</a>' +
      "</div>";
    document.getElementById("crumb").classList.add("is-hidden");
    document.getElementById("teacher-comments").innerHTML = "";
    document.getElementById("support-text").textContent = D.support;
    document.getElementById("teacher-empty").classList.remove("is-hidden");
    return;
  }

  document.title = "مدرس: " + teacher.name + " — سبزلرن";
  document.getElementById("crumb-name").textContent = teacher.name;

  /* the comments box says "login required" only when there is no session;
     with the demo backend the same note is the comment form's hint */
  var authNote = document.querySelector(".teacher-body .login-note");
  if (authNote && App.auth && App.auth.isAuthed()) authNote.classList.add("is-hidden");

  var courses = D.coursesOfTeacher(slug);
  var students = teacher.studentsNum;
  var rate = "۵";
  var studentsLabel = students > 1000 ? App.faNum(Math.round(students / 1000)) + " هزار" : App.faNum(students);

  var teacherUrl = location.origin + location.pathname + "?t=" + teacher.slug;
  document.getElementById("teacher-side").innerHTML =
    '<div class="teacher-card">' +
      '<div class="tc-avatar-lg"><img src="' + IMG + teacher.avatar + '" alt="' + teacher.name + '"></div>' +
      '<h2 class="tc-name">' + teacher.name + "</h2>" +
      '<span class="tc-role">' + teacher.role + "</span>" +
      '<p class="tc-bio">' + teacher.bio + "</p>" +
      '<div class="tc-stats">' +
        '<div class="tc-stat"><b>' + App.faNum(courses.length) + "</b><span>دوره آموزشی</span></div>" +
        '<div class="tc-stat"><b>' + studentsLabel + "</b><span>دانشجو</span></div>" +
        '<div class="tc-stat"><b>' + rate + "</b><span>امتیاز مدرس</span></div>" +
      "</div>" +
      '<a href="courses.html" class="tc-btn">مشاهده همه محصولات آموزشی' + svg("i-arrow-l") + "</a>" +
    "</div>" +
    '<div class="share-row">' +
      '<span class="share-t">' + svg("i-share") + "اشتراک گذاری:</span>" +
      '<a href="#" class="share-ic" data-copy="' + teacherUrl + '" data-demo="لینک مدرس کپی نشد؛ آدرس صفحه را دستی کپی کنید" aria-label="کپی لینک صفحه مدرس">' + svg("i-share") + "</a>" +
      '<a href="https://t.me/share/url?url=' + encodeURIComponent(teacherUrl) + '" target="_blank" rel="noopener" class="share-ic" aria-label="اشتراک گذاری در تلگرام">' + svg("i-tg") + "</a>" +
      '<a href="https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(teacherUrl) + '" target="_blank" rel="noopener" class="share-ic" aria-label="اشتراک گذاری در لینکدین">' + svg("i-in") + "</a>" +
    "</div>";

  document.getElementById("support-text").textContent = D.support;

  /* courses grid (shared card with add-to-cart) */
  var grid = document.getElementById("teacher-grid");
  if (!courses.length) {
    document.getElementById("teacher-empty").classList.remove("is-hidden");
  } else {
    courses.forEach(function (c) {
      grid.appendChild(App.courseCard(c, { linkTeacher: false }));
    });
  }

  /* demo comments: pull seeds from all teacher courses */
  var allSeeds = [];
  courses.forEach(function (c) {
    (D.seedComments[c.id] || []).forEach(function (cm) {
      allSeeds.push(cm);
    });
  });
  var box = document.getElementById("teacher-comments");
  if (!allSeeds.length) {
    box.innerHTML = '<p class="cb-text is-muted">برای این مدرس هنوز نظری ثبت نشده.</p>';
  } else {
    box.innerHTML = allSeeds.map(function (cm) {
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
})();
