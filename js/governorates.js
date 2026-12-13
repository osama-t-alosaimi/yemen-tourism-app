/* Yemen Tourism App — governorate profiles ("عن المحافظة").
 *
 * Wikipedia-grade, sourced profiles for the governorates represented in
 * the app (Ibb and Sanaa in depth first). Data lives in
 * data/governorates.json with the census/estimate year stated for every
 * population figure: Yemen's last full census is old (2004) and modern
 * estimates differ, so estimates are labelled as estimates, never as
 * confirmed counts.
 *
 * UI: when a city/governorate filter is selected, a summary card with
 * stat tiles appears above the grid; "اقرأ عن المحافظة" opens a full
 * profile page. Browsing is otherwise unchanged.
 */
(function (global) {
  "use strict";

  /* ---------- Pure helpers (also unit-tested under Node) ---------- */

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function formatNumber(value) {
    var n = Number(value);
    if (!isFinite(n)) return "";
    try {
      return n.toLocaleString("ar-EG");
    } catch (err) {
      return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "٬");
    }
  }

  function populationLabel(pop) {
    if (!pop || pop.value == null) return "";
    var label = formatNumber(pop.value) + " نسمة";
    if (pop.year) label += " (" + pop.year + ")";
    if (pop.type) label += " — " + pop.type;
    return label;
  }

  function areaLabel(area) {
    if (!area || area.value == null) return "";
    return formatNumber(area.value) + " كم²";
  }

  function extentLabel(extent) {
    if (!extent) return "";
    var parts = [];
    if (extent.northSouthKm) {
      parts.push("شمال–جنوب نحو " + formatNumber(extent.northSouthKm) + " كم");
    }
    if (extent.eastWestKm) {
      parts.push("شرق–غرب نحو " + formatNumber(extent.eastWestKm) + " كم");
    }
    return parts.join("، ");
  }

  /* Stat tiles shown on the card and profile; missing data is omitted,
     never invented. */
  function statTiles(gov) {
    var tiles = [];
    function add(label, value, note) {
      if (value) tiles.push({ label: label, value: value, note: note || "" });
    }
    add("السكان", populationLabel(gov.population),
      gov.population ? (gov.population.sourceShort || gov.population.source || "") : "");
    add("المساحة", areaLabel(gov.areaKm2),
      gov.areaKm2 ? (gov.areaKm2.sourceShort || gov.areaKm2.source || "") : "");
    add("المديريات", gov.districtsCount != null ? formatNumber(gov.districtsCount) : "",
      gov.districtsNote || "");
    add("المدن", gov.citiesCount != null ? formatNumber(gov.citiesCount) : "");
    add("القرى", gov.villagesCount != null ? formatNumber(gov.villagesCount) : "");
    add("الامتداد", extentLabel(gov.extent),
      gov.extent && gov.extent.note ? gov.extent.note : "");
    add("العاصمة/المركز", gov.capital || "");
    return tiles;
  }

  function findByName(list, name) {
    var target = String(name || "").trim();
    if (!target) return null;
    for (var i = 0; i < (list || []).length; i++) {
      if (String(list[i].name || "").trim() === target) return list[i];
    }
    return null;
  }

  var api = {
    escapeHtml: escapeHtml,
    formatNumber: formatNumber,
    populationLabel: populationLabel,
    areaLabel: areaLabel,
    extentLabel: extentLabel,
    statTiles: statTiles,
    findByName: findByName
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  global.YemenGovernorates = api;

  /* ---------- Browser UI ---------- */

  if (typeof document === "undefined" || !document.getElementById) return;

  var governorates = null; /* null = not loaded yet */
  var loadFailed = false;

  function load() {
    if (governorates !== null || loadFailed) return Promise.resolve(governorates);
    /* Instant copy from the last live update, refreshed in background. */
    if (typeof readCachedGovernorates === "function") {
      var cached = readCachedGovernorates();
      if (cached) {
        governorates = cached;
        if (typeof refreshGovernoratesFromMirror === "function") {
          refreshGovernoratesFromMirror().then(function (fresh) {
            if (fresh) governorates = fresh;
          }).catch(function () {});
        }
        return Promise.resolve(governorates);
      }
    }
    return fetch("data/governorates.json", { cache: "no-cache" })
      .then(function (res) {
        if (!res.ok) throw new Error("governorates " + res.status);
        return res.json();
      })
      .then(function (data) {
        governorates = (data && data.governorates) || [];
        return governorates;
      })
      .catch(function () {
        loadFailed = true;
        governorates = [];
        return governorates;
      });
  }

  function tilesHtml(gov, limit) {
    var tiles = statTiles(gov);
    if (limit) tiles = tiles.slice(0, limit);
    if (!tiles.length) return "";
    return '<div class="gov-stats">' + tiles.map(function (t) {
      return '<div class="gov-stat"><span class="gov-stat-value">' +
        escapeHtml(t.value) + '</span><span class="gov-stat-label">' +
        escapeHtml(t.label) + "</span>" +
        (t.note ? '<span class="gov-stat-note">' + escapeHtml(t.note) + "</span>" : "") +
        "</div>";
    }).join("") + "</div>";
  }

  function sectionHtml(title, body) {
    if (!body) return "";
    return '<section class="detail-section"><h3>' + escapeHtml(title) +
      "</h3><p>" + escapeHtml(body) + "</p></section>";
  }

  /* Traditional clothing + famous dishes of the governorate.
     Data: gov.culture = { clothing: {title,text,photo}, food: {...} }
     Photos are documented free/permissioned only; credits go to the
     sources block at the very bottom of the page. */
  function cultureCardHtml(kindLabel, item) {
    if (!item || (!item.text && !item.photo)) return "";
    var photo = item.photo && item.photo.url
      ? '<figure class="gov-culture-photo"><img src="' +
        escapeHtml(item.photo.url) + '" alt="' +
        escapeHtml(item.title || kindLabel) +
        '" loading="lazy" onerror="this.parentNode.style.display=\'none\'"></figure>'
      : "";
    return '<article class="gov-culture-card">' + photo +
      '<div class="gov-culture-body"><span class="gov-culture-kind">' +
      escapeHtml(kindLabel) + "</span>" +
      (item.title ? "<h4>" + escapeHtml(item.title) + "</h4>" : "") +
      (item.text ? "<p>" + escapeHtml(item.text) + "</p>" : "") +
      "</div></article>";
  }

  function cultureHtml(gov) {
    var c = gov.culture;
    if (!c) return "";
    var cards = cultureCardHtml("الزي الشعبي", c.clothing) +
      cultureCardHtml("الأكلات المشهورة", c.food);
    if (!cards) return "";
    return '<section class="detail-section gov-culture"><h3>الزي الشعبي والأكلات</h3>' +
      '<div class="gov-culture-grid">' + cards + "</div></section>";
  }

  function cultureCredits(gov) {
    var c = gov.culture || {};
    return [c.clothing, c.food].filter(function (item) {
      return item && item.photo && (item.photo.author || item.photo.pageUrl);
    }).map(function (item) {
      return {
        author: item.photo.author || "",
        license: item.photo.license || "",
        pageUrl: item.photo.pageUrl || "",
        title: item.photo.title || item.title || ""
      };
    });
  }

  function openProfile(gov) {
    var page = document.getElementById("govPage");
    if (!page) return;
    var landmarks = (gov.landmarks || []).length
      ? '<section class="detail-section"><h3>أبرز المعالم</h3><div class="gov-landmarks">' +
        gov.landmarks.map(function (name) {
          return '<span class="meta-pill">' + escapeHtml(name) + "</span>";
        }).join("") + "</div></section>"
      : "";
    var facts = (gov.facts || []).length
      ? '<section class="detail-section"><h3>حقائق سريعة</h3><ul class="facts-list">' +
        gov.facts.map(function (f) { return "<li>" + escapeHtml(f) + "</li>"; }).join("") +
        "</ul></section>"
      : "";
    /* Trusted sources last of all, as small badges. */
    var sources = global.YemenSources
      ? global.YemenSources.badgesHtml(gov.sources, cultureCredits(gov))
      : "";
    page.innerHTML =
      '<div class="detail-topbar"><button type="button" class="btn ghost small" id="govBack">→ رجوع</button>' +
        '<span class="detail-topbar-title">عن ' + escapeHtml(gov.name) + "</span></div>" +
      '<div class="detail-body wrap">' +
        "<h2>" + escapeHtml(gov.title || ("محافظة " + gov.name)) + "</h2>" +
        (gov.summary ? '<p class="details-desc">' + escapeHtml(gov.summary) + "</p>" : "") +
        tilesHtml(gov) +
        '<p class="gov-census-note">تنبيه إحصائي: آخر تعداد سكاني شامل في اليمن ' +
          "قديم (2004)، والأرقام الأحدث تقديرات تقريبية تختلف بين المصادر؛ " +
          "لذلك تُذكر سنة كل رقم ونوعه (تعداد/تقدير) ولا يُقدَّم التقدير على أنه مؤكد.</p>" +
        sectionHtml("الموقع والحدود", gov.location && gov.borders
          ? gov.location + " " + gov.borders
          : (gov.location || gov.borders)) +
        sectionHtml("المناخ", gov.climate) +
        sectionHtml("التضاريس", gov.terrain) +
        sectionHtml("لمحة تاريخية", gov.history) +
        cultureHtml(gov) +
        landmarks + facts +
        sectionHtml("ملاحظات الأرقام ومصادرها",
          [gov.population && gov.population.source
             ? "السكان: " + gov.population.source : "",
           gov.areaKm2 && gov.areaKm2.source
             ? "المساحة: " + gov.areaKm2.source : "",
           gov.districtsNote ? "المديريات: " + gov.districtsNote : "",
           gov.extent && gov.extent.note ? "الامتداد: " + gov.extent.note : ""]
            .filter(Boolean).join(" ")) +
        sources +
      "</div>";
    page.classList.remove("hidden");
    page.scrollTop = 0;
    document.body.classList.add("detail-open");
    try { history.pushState({ governorate: gov.id }, ""); } catch (e) { /* file:// */ }
    document.getElementById("govBack").addEventListener("click", function () {
      closeProfile();
      try { history.back(); } catch (e) { /* noop */ }
    });
  }

  function closeProfile() {
    var page = document.getElementById("govPage");
    if (!page || page.classList.contains("hidden")) return;
    page.classList.add("hidden");
    page.innerHTML = "";
    document.body.classList.remove("detail-open");
  }
  global.addEventListener("popstate", closeProfile);

  /* Summary card above the grid when a governorate filter is selected.
     Called by app.js render(); hides itself for "كل المدن" or unknown
     cities so normal browsing is untouched. */
  api.renderCard = function (cityName) {
    var mount = document.getElementById("govCard");
    if (!mount) return;
    function draw() {
      var gov = findByName(governorates, cityName);
      if (!gov) {
        mount.classList.add("hidden");
        mount.innerHTML = "";
        return;
      }
      mount.innerHTML =
        '<div class="gov-card">' +
          '<div class="gov-card-head"><h3>عن ' +
            escapeHtml(gov.title || ("محافظة " + gov.name)) + "</h3>" +
            '<button type="button" class="btn gold small" id="govOpen">اقرأ عن المحافظة</button></div>' +
          (gov.summary ? '<p class="gov-summary">' + escapeHtml(gov.summary) + "</p>" : "") +
          tilesHtml(gov, 4) +
        "</div>";
      mount.classList.remove("hidden");
      document.getElementById("govOpen").addEventListener("click", function () {
        openProfile(gov);
      });
    }
    if (governorates === null && !loadFailed) {
      load().then(draw);
    } else {
      draw();
    }
  };
})(typeof window !== "undefined" ? window : globalThis);
