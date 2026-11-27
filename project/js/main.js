/* ===== SabzLearn Clone — Homepage Script (v3) ===== */
(function () {
  "use strict";

  var IMG = "assets/img/";
  var D = window.SITE_DATA;
  var L = window.SITE_LAYOUT || { svg: function (n) { return '<svg class="ic" aria-hidden="true"><use href="#' + n + '"></use></svg>'; } };

  function svg(name) { return L.svg(name); }

  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  }

  /* ---------- course card -> shared builder ---------- */
  function courseCard(c) {
    return App.courseCard(c, { reveal: true });
  }

  /* ---------- category card ---------- */
  function catCard(c) {
    var n = D.coursesOfCat(c.slug).length;
    var card = el("a", "cat-card reveal");
    card.href = "courses.html?cat=" + c.slug;
    card.innerHTML =
      '<img src="' + IMG + c.icon + '" alt="' + c.name + '" class="cat-icon">' +
      "<h3>" + c.name + "</h3>" +
      '<span class="cat-pill">' + App.faNum(n) + " دوره آموزشی</span>";
    return card;
  }

  /* ---------- article card ---------- */
  function articleCard(a) {
    var card = el("article", "article-card reveal");
    card.innerHTML =
      '<a href="article.html?id=' + a._idx + '" class="cover"><img src="' + IMG + a.cover + '" alt="' + a.title + '" loading="lazy"></a>' +
      '<a href="article.html?id=' + a._idx + '" class="c-title">' + a.title + "</a>" +
      '<p class="c-desc">' + a.desc + "</p>" +
      '<div class="a-meta">' +
        '<div class="t-name"><img src="' + IMG + a.avatar + '" alt="' + a.author + '"><span>' + a.author + "</span></div>" +
        '<span class="read-pill">' + svg("i-clock") + a.time + "</span>" +
      "</div>" +
      '<a href="article.html?id=' + a._idx + '" class="read-btn"><span>مطالعه مقاله</span>' + svg("i-arrow-l") + "</a>";
    return card;
  }

  /* ---------- review card ---------- */
  function reviewCard(r) {
    var stars = "";
    for (var i = 0; i < 5; i++) stars += svg("i-star-f");
    var card = el("article", "review-card reveal");
    card.innerHTML =
      '<p class="r-text">' + r.text + "</p>" +
      '<div class="r-foot">' +
        '<div class="r-user">' +
          '<img src="' + IMG + r.avatar + '" alt="' + r.name + '">' +
          '<div class="r-info"><span class="r-name">' + r.name + '</span><span class="r-stars">' + stars + "</span></div>" +
        "</div>" +
        '<span class="r-badge">' + r.badge + "</span>" +
      "</div>";
    return card;
  }

  /* ---------- render all ---------- */
  function render() {
    var paid = D.courses.filter(function (c) { return !c.free; });
    var isNew = D.courses.filter(function (c) { return c.isNew && !c.free; });
    var free = D.courses.filter(function (c) { return c.free; });

    var g1 = document.getElementById("latest-grid");
    paid.slice(0, 8).forEach(function (c) { g1.appendChild(courseCard(c)); });

    var cats = document.getElementById("cats-track");
    D.cats.filter(function (c) { return D.coursesOfCat(c.slug).length; })
      .forEach(function (c) { cats.appendChild(catCard(c)); });

    var g2 = document.getElementById("newest-track");
    isNew.forEach(function (c) { var n = courseCard(c); n.classList.add("is-slide"); g2.appendChild(n); });

    var arts = document.getElementById("articles-grid");
    D.articles.forEach(function (a) { arts.appendChild(articleCard(a)); });

    var rev = document.getElementById("reviews-track");
    D.reviews.forEach(function (r) { var n = reviewCard(r); n.classList.add("is-slide"); rev.appendChild(n); });

    var g3 = document.getElementById("free-grid");
    free.forEach(function (c) { g3.appendChild(courseCard(c)); });
  }

  /* ---------- carousels ---------- */
  function setupCarousel(id, prevId, nextId) {
    var track = document.getElementById(id);
    if (!track) return;
    var scroller = track.parentElement; /* the .carousel box is the scroll container */
    var prev = document.getElementById(prevId);
    var next = document.getElementById(nextId);

    function step() {
      var card = track.querySelector(".is-slide, .cat-card");
      if (!card) return 300;
      var gap = parseFloat(getComputedStyle(track).columnGap || getComputedStyle(track).gap) || 20;
      return card.getBoundingClientRect().width + gap;
    }
    function update() {
      var max = scroller.scrollWidth - scroller.clientWidth - 4;
      var x = Math.abs(scroller.scrollLeft);
      if (prev) prev.classList.toggle("is-off", x <= 4);
      if (next) next.classList.toggle("is-off", x >= max);
    }
    var dirMul = getComputedStyle(track).direction === "ltr" ? 1 : -1;
    if (prev) prev.addEventListener("click", function () { scroller.scrollBy({ left: -dirMul * step(), behavior: "smooth" }); });
    if (next) next.addEventListener("click", function () { scroller.scrollBy({ left: dirMul * step(), behavior: "smooth" }); });
    scroller.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);

    /* drag to scroll (desktop) — scrollLeft moves opposite to the pointer,
       in both LTR and modern RTL scrollers */
    var down = false, startX = 0, startL = 0, moved = false;
    track.addEventListener("pointerdown", function (e) {
      if (e.pointerType !== "mouse") return;
      down = true; moved = false; startX = e.clientX; startL = scroller.scrollLeft;
      scroller.classList.add("dragging");
    });
    window.addEventListener("pointermove", function (e) {
      if (!down) return;
      var dx = e.clientX - startX;
      if (Math.abs(dx) > 4) moved = true;
      scroller.scrollLeft = startL - dx;
    });
    window.addEventListener("pointerup", function () {
      down = false; scroller.classList.remove("dragging");
    });
    track.addEventListener("click", function (e) { if (moved) { e.preventDefault(); moved = false; } }, true);
    update();
  }

  /* ---------- info expand ---------- */
  function setupInfo() {
    var btn = document.getElementById("info-toggle");
    var box = document.getElementById("info-card");
    if (!btn || !box) return;
    btn.addEventListener("click", function () {
      box.classList.toggle("is-open");
    });
  }

  /* ---------- hero search -> products page ---------- */
  function setupSearch() {
    var form = document.getElementById("hero-search");
    if (!form) return;
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var q = form.querySelector("input").value.trim();
      location.href = "courses.html" + (q ? "?search=" + encodeURIComponent(q) : "");
    });
  }

  /* ---------- reveal on scroll ---------- */
  function setupReveal() {
    if (!("IntersectionObserver" in window)) {
      document.querySelectorAll(".reveal").forEach(function (n) { n.classList.add("in"); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          var node = en.target;
          node.classList.add("in");
          io.unobserve(node);
          /* drop the reveal transition once played, so card hover keeps
             its own fast transition (0.3s) instead of the 0.6s reveal one */
          node.addEventListener("transitionend", function done() {
            node.classList.remove("reveal", "in");
            node.style.transitionDelay = "";
            node.removeEventListener("transitionend", done);
          });
        }
      });
    }, { threshold: 0.08, rootMargin: "0px 0px -30px 0px" });
    document.querySelectorAll(".reveal").forEach(function (n, i) {
      n.style.transitionDelay = (i % 4) * 60 + "ms";
      io.observe(n);
    });
  }

  /* ---------- center reviews carousel initially ---------- */
  function centerReviews() {
    var track = document.getElementById("reviews-track");
    if (!track) return;
    var car = track.parentElement;
    var mid = track.children[2];
    if (!mid || !car) return;
    var carRect = car.getBoundingClientRect();
    var midRect = mid.getBoundingClientRect();
    var target = car.scrollLeft + (midRect.left - carRect.left) - (car.clientWidth - midRect.width) / 2;
    car.scrollLeft = target;
  }

  document.addEventListener("DOMContentLoaded", function () {
    render();
    setupCarousel("cats-track", "cats-prev", "cats-next");
    setupCarousel("newest-track", "newest-prev", "newest-next");
    setupCarousel("reviews-track", "rev-prev", "rev-next");
    centerReviews();
    setupInfo();
    setupSearch();
    setupReveal();
  });
})();
