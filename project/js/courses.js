/* =====================================================
   SabzLearn Clone — Products Page Logic (v3)
   Filters: category / type / level + search + sort
   URL params: ?cat=frontend&q=PHP&search=...&free=1
   ===================================================== */
(function () {
  "use strict";

  var D = window.SITE_DATA;
  var PAGE_SIZE = 8;
  var params = new URLSearchParams(location.search);

  var state = {
    cat: params.get("cat") || "",
    q: params.get("q") || params.get("search") || "",
    type: params.get("free") === "1" ? "free" : "all",
    level: "",
    sort: "new",
    shown: PAGE_SIZE
  };

  var grid = document.getElementById("courses-grid");
  var countEl = document.getElementById("result-count");
  var tagsEl = document.getElementById("result-tags");
  var emptyEl = document.getElementById("courses-empty");
  var loadWrap = document.getElementById("load-more-wrap");
  var searchInput = document.getElementById("course-search");
  var sortSelect = document.getElementById("course-sort");

  /* ---------- reusable card (shared builder) ---------- */
  function courseCard(c) {
    return App.courseCard(c);
  }

  /* ---------- filters UI ---------- */
  function buildCats() {
    var box = document.getElementById("filter-cats");
    var total = D.courses.length;
    var html = '<li><button type="button" class="f-item' + (!state.cat ? " is-active" : "") + '" data-cat="">همه دسته‌ها <i>' + App.faNum(total) + "</i></button></li>";
    D.cats.forEach(function (c) {
      var n = D.coursesOfCat(c.slug).length;
      if (!n) return;
      html += '<li><button type="button" class="f-item' + (state.cat === c.slug ? " is-active" : "") + '" data-cat="' + c.slug + '">' + c.name + " <i>" + App.faNum(n) + "</i></button></li>";
    });
    box.innerHTML = html;
    box.querySelectorAll(".f-item").forEach(function (b) {
      b.addEventListener("click", function () {
        state.cat = b.getAttribute("data-cat");
        state.shown = PAGE_SIZE;
        buildCats();
        render();
      });
    });
  }

  function buildLevels() {
    var levels = [];
    D.courses.forEach(function (c) { if (c.level !== "همه سطوح" && levels.indexOf(c.level) < 0) levels.push(c.level); });
    var box = document.getElementById("filter-levels");
    var html = '<li><button type="button" class="f-item' + (!state.level ? " is-active" : "") + '" data-level="">همه سطوح</button></li>';
    levels.forEach(function (l) {
      html += '<li><button type="button" class="f-item' + (state.level === l ? " is-active" : "") + '" data-level="' + l + '">' + l + "</button></li>";
    });
    box.innerHTML = html;
    box.querySelectorAll(".f-item").forEach(function (b) {
      b.addEventListener("click", function () {
        state.level = b.getAttribute("data-level");
        state.shown = PAGE_SIZE;
        buildLevels();
        render();
      });
    });
  }

  document.getElementById("filter-type").addEventListener("click", function (e) {
    var b = e.target.closest(".f-item");
    if (!b) return;
    state.type = b.getAttribute("data-type");
    state.shown = PAGE_SIZE;
    this.querySelectorAll(".f-item").forEach(function (n) { n.classList.toggle("is-active", n === b); });
    render();
  });

  /* shared reset: sidebar button + empty-state button (also fixes the
     missed sort select and cleans ?q/?free from the URL) */
  function resetFilters() {
    state.cat = ""; state.q = ""; state.type = "all"; state.level = ""; state.sort = "new"; state.shown = PAGE_SIZE;
    searchInput.value = "";
    if (sortSelect) sortSelect.value = "new";
    buildCats(); buildLevels();
    document.getElementById("filter-type").querySelectorAll(".f-item").forEach(function (n) {
      n.classList.toggle("is-active", n.getAttribute("data-type") === "all");
    });
    if (history.replaceState) history.replaceState(null, "", "courses.html");
    render();
  }
  document.getElementById("filter-reset").addEventListener("click", resetFilters);
  var clearEmptyBtn = document.getElementById("courses-clear");
  if (clearEmptyBtn) clearEmptyBtn.addEventListener("click", function () {
    resetFilters();
    grid.scrollIntoView({ block: "start" });
  });

  /* mobile filter drawer: backdrop + close button + scroll lock + Esc */
  var backdrop = App.el("div", "filters-backdrop");
  document.body.appendChild(backdrop);
  var closeBtn = App.el("button", "filters-close");
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "بستن فیلترها");
  closeBtn.innerHTML = '<svg class="ic" aria-hidden="true"><use href="#i-x"/></svg>';
  document.getElementById("filters").appendChild(closeBtn);

  function setFilters(open) {
    document.body.classList.toggle("filters-open", open);
    document.getElementById("filter-toggle").classList.toggle("is-open", open);
    document.getElementById("filter-toggle").setAttribute("aria-expanded", open ? "true" : "false");
    App.lockScroll(open);
  }
  document.getElementById("filter-toggle").addEventListener("click", function () {
    setFilters(!document.body.classList.contains("filters-open"));
  });
  backdrop.addEventListener("click", function () { setFilters(false); });
  closeBtn.addEventListener("click", function () { setFilters(false); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && document.body.classList.contains("filters-open")) setFilters(false);
  });
  /* reset drawer state when resizing up to desktop */
  window.addEventListener("resize", function () {
    if (window.innerWidth > 992 && document.body.classList.contains("filters-open")) setFilters(false);
  });

  /* search + sort */
  var searchTimer = null;
  searchInput.addEventListener("input", function () {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      state.q = searchInput.value.trim();
      state.shown = PAGE_SIZE;
      render();
    }, 180);
  });
  sortSelect.addEventListener("change", function () {
    state.sort = sortSelect.value;
    state.shown = PAGE_SIZE;
    render();
  });

  /* ---------- filtering + sorting ---------- */
  function filtered() {
    var list = D.courses.slice();

    if (state.cat) list = list.filter(function (c) { return c.cat === state.cat; });
    if (state.type === "free") list = list.filter(function (c) { return c.free; });
    if (state.type === "paid") list = list.filter(function (c) { return !c.free; });
    if (state.level) list = list.filter(function (c) { return c.level === state.level; });

    if (state.q) {
      var q = state.q.toLowerCase();
      var qFa = App.enNum(state.q);
      list = list.filter(function (c) {
        var hay = (c.title + " " + c.desc + " " + c.teacher + " " + (D.findCat(c.cat) ? D.findCat(c.cat).name : "") + " " + (c.topic || "")).toLowerCase();
        return hay.indexOf(q) > -1 || hay.indexOf(qFa) > -1 || c.title.indexOf(state.q) > -1;
      });
    }

    var sorters = {
      new: function (a, b) { return (b.isNew ? 1 : 0) - (a.isNew ? 1 : 0) || b.studentsNum - a.studentsNum; },
      popular: function (a, b) { return b.studentsNum - a.studentsNum; },
      cheap: function (a, b) { return a.priceNum - b.priceNum; },
      expensive: function (a, b) { return b.priceNum - a.priceNum; },
      rate: function (a, b) { return b.rateNum - a.rateNum || b.studentsNum - a.studentsNum; }
    };
    list.sort(sorters[state.sort] || sorters.new);
    return list;
  }

  /* ---------- render ---------- */
  function render() {
    var list = filtered();
    var slice = list.slice(0, state.shown);

    grid.innerHTML = "";
    slice.forEach(function (c) { grid.appendChild(courseCard(c)); });

    countEl.textContent = App.faNum(list.length) + " دوره برای شما پیدا شد";

    /* active filter tags */
    var tags = [];
    if (state.cat) { var cat = D.findCat(state.cat); if (cat) tags.push({ t: cat.name, k: "cat" }); }
    if (state.q) tags.push({ t: "جستجو: " + App.esc(state.q), k: "q" });
    if (state.type !== "all") tags.push({ t: state.type === "free" ? "رایگان" : "نقدی", k: "type" });
    if (state.level) tags.push({ t: state.level, k: "level" });
    tagsEl.innerHTML = tags.map(function (tg) {
      return '<button type="button" class="r-tag" data-k="' + tg.k + '">' + tg.t +
        '<svg class="ic"><use href="#i-x"></use></svg></button>';
    }).join("");
    tagsEl.querySelectorAll(".r-tag").forEach(function (b) {
      b.addEventListener("click", function () {
        var k = b.getAttribute("data-k");
        if (k === "cat") state.cat = "";
        if (k === "q") { state.q = ""; searchInput.value = ""; }
        if (k === "type") state.type = "all";
        if (k === "level") state.level = "";
        state.shown = PAGE_SIZE;
        buildCats(); buildLevels();
        document.getElementById("filter-type").querySelectorAll(".f-item").forEach(function (n) {
          n.classList.toggle("is-active", n.getAttribute("data-type") === state.type);
        });
        render();
      });
    });

    emptyEl.classList.toggle("is-hidden", list.length > 0);
    loadWrap.classList.toggle("is-hidden", list.length <= state.shown);
  }

  document.getElementById("load-more").addEventListener("click", function () {
    state.shown += PAGE_SIZE;
    render();
  });

  /* ---------- init ---------- */
  if (state.q) searchInput.value = state.q;
  if (state.sort && params.get("sort")) { state.sort = params.get("sort"); sortSelect.value = state.sort; }
  document.getElementById("filter-type").querySelectorAll(".f-item").forEach(function (n) {
    n.classList.toggle("is-active", n.getAttribute("data-type") === state.type);
  });
  buildCats();
  buildLevels();
  render();
})();
