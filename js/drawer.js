/* Yemen Tourism App — side drawer.
   Same drawer Osama approved in Rahhal World (solid readable surface,
   icon tiles, count badges, .28s slide, scrim + Escape to close),
   with Yemen-only sections wired to this app's real functions. */
(function () {
  "use strict";

  var ICON = {
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4.5 20c1.4-3.4 4.2-5 7.5-5s6.1 1.6 7.5 5"/></svg>',
    landmark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 21h18M5 21v-9M9.5 21v-9M14.5 21v-9M19 21v-9M2.5 12L12 4l9.5 8z"/></svg>',
    hotel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M2.5 21h19M16 9h3a1.5 1.5 0 0 1 1.5 1.5V21M8 7h.01M11 7h.01M8 11h.01M11 11h.01"/></svg>',
    region: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M9 4L3.5 6v14L9 18l6 2 5.5-2V4L15 6 9 4zM9 4v14M15 6v14"/></svg>',
    bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.6 3H4.4L6 16z"/><path d="M10 21a2.2 2.2 0 0 0 4 0"/></svg>',
    bookmark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M6 3.5h12V21l-6-4.2L6 21z"/></svg>',
    plan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8 3v4M16 3v4M12 13v5M9.5 15.5h5"/></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.8 1.8M16.7 16.7l1.8 1.8M18.5 5.5l-1.8 1.8M7.3 16.7l-1.8 1.8"/></svg>',
    help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M9.6 9.4A2.6 2.6 0 1 1 12 12.4V14"/><circle cx="12" cy="17.4" r=".6" fill="currentColor"/></svg>',
    mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 7l8.5 6 8.5-6"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3l7 2.5V11c0 4.6-3 8.4-7 10-4-1.6-7-5.4-7-10V5.5z"/><path d="M9 11.5l2.2 2.2L15.5 9.5" stroke-linecap="round"/></svg>',
    chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M14.5 5L8 12l6.5 7"/></svg>'
  };

  var drawer = document.getElementById("drawer");
  var scrim = document.getElementById("scrim");
  var menuBtn = document.getElementById("btnMenu");
  if (!drawer || !scrim || !menuBtn) return;

  var govsOpen = false;

  function esc(s) {
    return typeof escapeHtml === "function" ? escapeHtml(s == null ? "" : s)
      : String(s == null ? "" : s);
  }
  function places() {
    try { return state.places || []; } catch (e) { return []; }
  }
  function count(type) {
    return places().filter(function (p) { return p.type === type; }).length;
  }
  function favCount() {
    try { return state.favorites.length; } catch (e) { return 0; }
  }
  function bookingCount() {
    try { return JSON.parse(localStorage.getItem("yt-bookings") || "[]").length; }
    catch (e) { return 0; }
  }
  function govList() {
    var seen = [], counts = {};
    places().forEach(function (p) {
      if (p.type !== "place") return;
      var city = (p.city || "").trim();
      if (!city) return;
      if (!counts[city]) { counts[city] = 0; seen.push(city); }
      counts[city] += 1;
    });
    var priority = ["صنعاء", "إب"].filter(function (c) { return counts[c]; });
    var rest = seen.filter(function (c) { return priority.indexOf(c) < 0; });
    return priority.concat(rest).map(function (c) {
      return { name: c, count: counts[c] };
    });
  }
  function signedInName() {
    var label = document.getElementById("userName");
    if (label && !label.classList.contains("hidden") && label.textContent.trim()) {
      return label.textContent.trim().replace(/^🌿\s*مرحباً بك يا\s*/, "")
        .replace(/\s*في سياحة اليمن$/, "");
    }
    return "";
  }
  function theme() {
    return document.documentElement.getAttribute("data-theme") === "dark"
      ? "dark" : "light";
  }
  function notifOn() {
    return "Notification" in window && Notification.permission === "granted";
  }

  /* Same item shape as Rahhal World: numeric sub becomes a count badge. */
  function drawerItem(icon, label, sub, action) {
    var isCount = sub != null && /^\d+$/.test(String(sub));
    return '<button type="button" class="drawer-item" data-action="' + action + '">' +
      '<span class="drawer-ico">' + icon + "</span>" +
      '<span class="grow"><b class="drawer-label">' + esc(label) + "</b>" +
      (sub && !isCount ? "<small>" + esc(sub) + "</small>" : "") + "</span>" +
      (isCount ? '<span class="drawer-count" aria-label="' + esc(sub) + '">' +
        esc(sub) + "</span>" : "") +
      '<span class="drawer-chev" aria-hidden="true">' + ICON.chev + "</span></button>";
  }

  function renderDrawer() {
    var name = signedInName();
    var govs = govList();
    var html =
      '<div class="drawer-head"><img src="icons/icon.svg" alt="" width="46" height="46">' +
      '<span class="grow"><b>سياحة اليمن</b><small>معالم وفنادق اليمن</small></span></div>' +
      drawerItem(ICON.user, name || "تسجيل الدخول",
        name ? "حسابي: الإعدادات والمفضلة والحجوزات"
             : "سجّل دخولك ليظهر اسمك وتُحفظ حجوزاتك", "login") +
      '<div class="drawer-group">أقسام اليمن</div>' +
      drawerItem(ICON.landmark, "المعالم السياحية", String(count("place")), "landmarks") +
      drawerItem(ICON.hotel, "الفنادق", String(count("hotel")), "hotels") +
      drawerItem(ICON.region, "المحافظات", String(govs.length), "governorates") +
      (govsOpen
        ? '<div class="drawer-sublist">' + govs.map(function (g) {
            return '<button type="button" class="drawer-subitem" data-gov="' +
              esc(g.name) + '"><span class="grow">' + esc(g.name) + "</span>" +
              '<span class="drawer-count">' + g.count + "</span></button>";
          }).join("") + "</div>"
        : "") +
      '<div class="drawer-sep"></div>' +
      '<div class="drawer-item"><span class="drawer-ico">' + ICON.bell + "</span>" +
      '<span class="grow"><b class="drawer-label">الإشعارات</b>' +
      "<small>تنبيه عند إضافة معالم أو فنادق جديدة</small></span>" +
      '<label class="switch"><input type="checkbox" id="drawerNotifToggle"' +
      (notifOn() ? " checked" : "") + "><i></i></label></div>" +
      '<div class="drawer-sep"></div>' +
      drawerItem(ICON.bookmark, "المفضلة", String(favCount()), "favorites") +
      drawerItem(ICON.plan, "حجوزاتي", String(bookingCount()), "bookings") +
      '<div class="drawer-sep"></div>' +
      drawerItem(ICON.sun, "المظهر", theme() === "dark" ? "داكن" : "فاتح", "theme") +
      drawerItem(ICON.help, "مساعدة", "كيف تستخدم التطبيق وتحجز فندقاً", "help") +
      drawerItem(ICON.mail, "تواصل معنا", "osama.t.alosaimi@gmail.com", "contact") +
      drawerItem(ICON.shield, "سياسة الخصوصية", "", "privacy");
    drawer.innerHTML = html;
    drawer.querySelectorAll("[data-action]").forEach(function (b) {
      b.addEventListener("click", function () { drawerAction(b.dataset.action); });
    });
    drawer.querySelectorAll("[data-gov]").forEach(function (b) {
      b.addEventListener("click", function () { openGovernorate(b.dataset.gov); });
    });
    var toggle = document.getElementById("drawerNotifToggle");
    if (toggle) toggle.addEventListener("change", function () {
      setNotifications(toggle.checked, toggle);
    });
  }

  function isDrawerOpen() { return drawer.classList.contains("open"); }
  function openDrawer() {
    renderDrawer();
    drawer.classList.add("open");
    drawer.setAttribute("aria-hidden", "false");
    scrim.hidden = false;
  }
  function closeDrawer() {
    drawer.classList.remove("open");
    drawer.setAttribute("aria-hidden", "true");
    scrim.hidden = true;
  }

  function goHome() {
    ["detailPage", "govPage", "profilePanel"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.classList.add("hidden");
    });
    document.body.classList.remove("detail-open");
  }
  function scrollToTabs() {
    var tabs = document.querySelector(".section-tabs");
    if (tabs) tabs.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function setSection(section, category) {
    goHome();
    try {
      if (state.section !== section) switchSection(section);
      state.category = category || "الكل";
      state.city = ALL_CITIES;
      state.query = "";
      if (els.search) els.search.value = "";
      render();
    } catch (e) { /* data still loading */ }
    scrollToTabs();
  }
  function openGovernorate(city) {
    closeDrawer();
    goHome();
    try {
      if (state.section !== "places") switchSection("places");
      state.city = city;
      state.category = "الكل";
      render();
    } catch (e) { /* data still loading */ }
    var card = document.getElementById("govCard");
    if (card && !card.classList.contains("hidden")) {
      card.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      scrollToTabs();
    }
  }
  function setNotifications(on, input) {
    if (!on) {
      if (typeof showToast === "function") {
        showToast("لإيقاف الإشعارات عطّلها من إعدادات المتصفح لهذا الموقع");
      }
      if (input) input.checked = notifOn();
      return;
    }
    if (!("Notification" in window)) {
      if (typeof showToast === "function") showToast("جهازك أو متصفحك لا يدعم الإشعارات");
      if (input) input.checked = false;
      return;
    }
    Notification.requestPermission().then(function (perm) {
      if (perm === "granted") {
        try {
          new Notification("سياحة اليمن", {
            body: "تم تفعيل الإشعارات. سننبهك عند إضافة معالم أو فنادق جديدة.",
            icon: "icons/icon-192.png"
          });
        } catch (e) { /* noop */ }
        if (typeof showToast === "function") showToast("الإشعارات مفعّلة 🔔");
      } else {
        if (input) input.checked = false;
        if (typeof showToast === "function") {
          showToast("لم تُفعَّل الإشعارات. يمكنك تفعيلها من إعدادات المتصفح");
        }
      }
    });
  }
  function openHelp() {
    goHome();
    var panel = document.getElementById("helpPanel");
    if (!panel) {
      panel = document.createElement("section");
      panel.id = "helpPanel";
      panel.className = "detail-page";
      document.body.appendChild(panel);
    }
    panel.innerHTML =
      '<div class="detail-body wrap">' +
      '<button type="button" class="btn ghost small" id="helpBack">→ رجوع</button>' +
      "<h2>مساعدة</h2>" +
      '<section class="detail-section"><h3>تصفح المعالم والفنادق</h3>' +
      "<p>اختر تبويب «المعالم السياحية» أو «الفنادق»، ثم صفِّ بالمحافظة أو التصنيف أو ابحث بالاسم. اضغط أي بطاقة لفتح صفحتها الكاملة بصورها وقصتها ومصادرها أسفل الصفحة.</p></section>" +
      '<section class="detail-section"><h3>المفضلة والتعليقات</h3>' +
      "<p>اضغط القلب على أي معلم أو فندق لإضافته لمفضلتك، وبعد تسجيل الدخول يمكنك تقييمه بالنجوم وكتابة تعليق يراه الزوار.</p></section>" +
      '<section class="detail-section"><h3>حجز فندق</h3>' +
      "<p>من صفحة الفندق اختر الغرفة واضغط «احجز»، وسيصل طلبك للفندق عبر واتساب ليؤكدوا الحجز ويتواصلوا معك. حجوزاتك محفوظة في «حسابي».</p></section>" +
      '<section class="detail-section"><h3>تسجيل الدخول</h3>' +
      "<p>الدخول بالبريد الإلكتروني: يصلك رمز من 6 أرقام، أدخله ليظهر اسمك أعلى التطبيق. التصفح متاح دون دخول.</p></section>" +
      "</div>";
    panel.classList.remove("hidden");
    document.getElementById("helpBack").addEventListener("click", function () {
      panel.classList.add("hidden");
    });
  }

  function drawerAction(a) {
    if (a === "governorates") { govsOpen = !govsOpen; renderDrawer(); return; }
    if (a === "theme") {
      var next = theme() === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try { localStorage.setItem("yt-theme", next); } catch (e) { /* noop */ }
      renderDrawer();
      return;
    }
    closeDrawer();
    if (a === "login") {
      if (signedInName() && typeof openProfile === "function") { goHome(); openProfile(); }
      else {
        var btn = document.getElementById("loginBtn");
        if (btn) btn.click();
      }
      return;
    }
    if (a === "landmarks") { setSection("places", "الكل"); return; }
    if (a === "hotels") { setSection("hotels", "الكل"); return; }
    if (a === "favorites") { setSection("places", "المفضلة"); return; }
    if (a === "bookings") {
      goHome();
      if (typeof openProfile === "function") openProfile();
      return;
    }
    if (a === "help") { openHelp(); return; }
    if (a === "contact") {
      window.location.href = "mailto:osama.t.alosaimi@gmail.com?subject=" +
        encodeURIComponent("سياحة اليمن — مساعدة وتواصل");
      return;
    }
    if (a === "privacy") { window.location.href = "privacy.html"; return; }
  }

  menuBtn.addEventListener("click", openDrawer);
  scrim.addEventListener("click", closeDrawer);
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && isDrawerOpen()) closeDrawer();
  });
  /* Device/browser back closes the drawer first instead of leaving. */
  window.addEventListener("popstate", function () {
    if (isDrawerOpen()) closeDrawer();
  });

  window.YemenDrawer = { open: openDrawer, close: closeDrawer, render: renderDrawer };
})();
