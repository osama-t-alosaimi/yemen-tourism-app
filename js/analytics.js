/* Yemen Tourism App — privacy-respecting anonymous analytics.
 *
 * Counts visits, approximate devices, install-button clicks, completed
 * installs (appinstalled), and most-viewed landmarks/governorates.
 * No names, no precise location, no personal fingerprint: the only
 * identifier is a random UUID generated on the device itself, which
 * says nothing about who the visitor is and resets if site data is
 * cleared (so "devices" is approximate by design).
 *
 * Events go to a Supabase table `analytics_events` over PostgREST with
 * the same public config as sign-in (js/auth-config.js). Row-level
 * security allows anonymous INSERT of a small fixed set of event types
 * only; raw events are not readable with the anon key. The admin panel
 * reads aggregate-only views (totals, daily, top places/governorates),
 * so no per-device rows ever leave the database. See README for the
 * SQL and the measurement limits.
 *
 * Until Supabase is configured, counters are kept only in this
 * device's localStorage and the admin panel labels them as such —
 * no fake numbers are ever shown as site-wide statistics.
 */
(function (global) {
  "use strict";

  var EVENT_TYPES = [
    "visit", "install_click", "app_installed",
    "place_view", "governorate_view"
  ];
  var LOCAL_KEY = "yemenAnalyticsLocalV1";
  var DEVICE_KEY = "yemenAnalyticsDeviceV1";
  var SESSION_KEY = "yemenAnalyticsSessionV1";
  var INSTALLED_KEY = "yemenAnalyticsInstalledV1";

  /* ---------- Pure helpers (also unit-tested under Node) ---------- */

  function isConfigured(config) {
    return Boolean(
      config &&
      String(config.SUPABASE_URL || "").trim() &&
      String(config.SUPABASE_ANON_KEY || "").trim()
    );
  }

  function baseUrl(config) {
    return String(config.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  }

  /* Local calendar day (YYYY-MM-DD) in the visitor's timezone, so
     "daily visits" matches the visitor's day, not UTC. */
  function dayKey(date) {
    var d = date || new Date();
    function pad(n) { return (n < 10 ? "0" : "") + n; }
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function cleanText(value, max) {
    return String(value == null ? "" : value).trim().slice(0, max || 120);
  }

  /* Build the row sent to Supabase. Only the fixed event types and the
     few aggregate fields below ever leave the device. */
  function eventPayload(type, deviceId, detail, date) {
    if (EVENT_TYPES.indexOf(type) === -1) return null;
    detail = detail || {};
    return {
      event_type: type,
      device_id: deviceId,
      place_id: type === "place_view" ? cleanText(detail.placeId, 80) || null : null,
      place_name: type === "place_view" ? cleanText(detail.placeName, 120) || null : null,
      governorate: (type === "place_view" || type === "governorate_view")
        ? cleanText(detail.governorate, 80) || null : null,
      event_day: dayKey(date)
    };
  }

  function emptyLocal() {
    return {
      visits: 0, installClicks: 0, installs: 0, placeViews: 0,
      days: {}, places: {}, governorates: {}
    };
  }

  function bump(map, key, label) {
    if (!key) return;
    if (!map[key]) map[key] = { label: label || key, count: 0 };
    if (label) map[key].label = label;
    map[key].count += 1;
  }

  /* Fold one event into the on-device aggregate counters. */
  function applyLocal(local, type, detail, date) {
    local = local || emptyLocal();
    detail = detail || {};
    var day = dayKey(date);
    if (!local.days[day]) {
      local.days[day] = { visits: 0, installClicks: 0, installs: 0 };
    }
    if (type === "visit") {
      local.visits += 1;
      local.days[day].visits += 1;
    } else if (type === "install_click") {
      local.installClicks += 1;
      local.days[day].installClicks += 1;
    } else if (type === "app_installed") {
      local.installs += 1;
      local.days[day].installs += 1;
    } else if (type === "place_view") {
      local.placeViews += 1;
      bump(local.places, cleanText(detail.placeId, 80),
        cleanText(detail.placeName, 120));
      bump(local.governorates, cleanText(detail.governorate, 80));
    } else if (type === "governorate_view") {
      bump(local.governorates, cleanText(detail.governorate, 80));
    }
    return local;
  }

  function topEntries(map, limit) {
    return Object.keys(map || {})
      .map(function (key) {
        return { key: key, label: map[key].label || key, count: map[key].count || 0 };
      })
      .sort(function (a, b) { return b.count - a.count; })
      .slice(0, limit || 10);
  }

  function recentDays(days, limit) {
    return Object.keys(days || {}).sort().reverse()
      .slice(0, limit || 14)
      .map(function (day) {
        var row = days[day] || {};
        return {
          day: day,
          visits: row.visits || 0,
          devices: row.devices == null ? null : row.devices,
          installClicks: row.installClicks || 0,
          installs: row.installs || 0
        };
      });
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /* ---------- Supabase REST client ---------- */

  function createClient(config, fetchImpl) {
    var doFetch = fetchImpl || global.fetch;
    var anonKey = String(config.SUPABASE_ANON_KEY || "").trim();
    /* Publishable keys (sb_publishable_...) go in apikey only; they
       are not JWTs and must not be sent as Authorization Bearer. */
    var headers = {
      "apikey": anonKey,
      "Content-Type": "application/json"
    };

    function request(url, options) {
      return doFetch(url, options).then(function (res) {
        return res.text().then(function (text) {
          var data = null;
          try { data = text ? JSON.parse(text) : null; } catch (err) { data = null; }
          if (!res.ok) {
            var failure = data || {};
            failure.status = res.status;
            throw failure;
          }
          return data;
        });
      });
    }

    function view(name, query) {
      return request(baseUrl(config) + "/rest/v1/" + name + (query || ""), {
        method: "GET", headers: headers
      });
    }

    return {
      insert: function (payload) {
        return request(baseUrl(config) + "/rest/v1/analytics_events", {
          method: "POST",
          headers: Object.assign({}, headers, { "Prefer": "return=minimal" }),
          body: JSON.stringify(payload),
          keepalive: true
        });
      },
      /* Aggregate-only views; raw events stay unreadable with anon key. */
      summary: function () {
        return Promise.all([
          view("analytics_totals", "?select=*"),
          view("analytics_daily", "?select=*&order=day.desc&limit=30"),
          view("analytics_top_places", "?select=*&order=views.desc&limit=10"),
          view("analytics_top_governorates", "?select=*&order=views.desc&limit=10")
        ]).then(function (parts) {
          return {
            totals: (parts[0] && parts[0][0]) || {},
            daily: parts[1] || [],
            topPlaces: parts[2] || [],
            topGovernorates: parts[3] || []
          };
        });
      }
    };
  }

  var api = {
    EVENT_TYPES: EVENT_TYPES,
    isConfigured: isConfigured,
    dayKey: dayKey,
    eventPayload: eventPayload,
    emptyLocal: emptyLocal,
    applyLocal: applyLocal,
    topEntries: topEntries,
    recentDays: recentDays,
    escapeHtml: escapeHtml,
    createClient: createClient
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  global.YemenAnalytics = api;

  /* ---------- Browser side ---------- */
  if (typeof document === "undefined") return;

  function storageGet(store, key) {
    try { return store.getItem(key); } catch (err) { return null; }
  }
  function storageSet(store, key, value) {
    try { store.setItem(key, value); } catch (err) { /* private mode */ }
  }

  function deviceId() {
    var id = storageGet(global.localStorage, DEVICE_KEY);
    if (!id) {
      id = (global.crypto && global.crypto.randomUUID)
        ? global.crypto.randomUUID()
        : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
            var r = Math.random() * 16 | 0;
            return (c === "x" ? r : (r & 0x3 | 0x8)).toString(16);
          });
      storageSet(global.localStorage, DEVICE_KEY, id);
    }
    return id;
  }

  function readLocal() {
    try {
      var parsed = JSON.parse(storageGet(global.localStorage, LOCAL_KEY) || "null");
      if (parsed && typeof parsed === "object") {
        var base = emptyLocal();
        Object.keys(base).forEach(function (k) {
          if (parsed[k] != null) base[k] = parsed[k];
        });
        return base;
      }
    } catch (err) { /* corrupted counters restart from zero */ }
    return emptyLocal();
  }

  function writeLocal(local) {
    storageSet(global.localStorage, LOCAL_KEY, JSON.stringify(local));
  }

  var config = global.YEMEN_AUTH_CONFIG || {};
  var client = isConfigured(config) ? createClient(config) : null;

  /* Record one event: always in the on-device counters, and in
     Supabase when configured. Failures are silent — analytics must
     never break the visitor's experience. */
  function track(type, detail) {
    var payload = eventPayload(type, deviceId(), detail);
    if (!payload) return;
    writeLocal(applyLocal(readLocal(), type, detail));
    if (client) client.insert(payload).catch(function () { /* offline etc. */ });
  }
  api.track = track;
  api.readLocal = readLocal;

  /* ----- Admin panel section (never shown to visitors) ----- */

  function statTile(value, label) {
    return '<div class="stat"><b>' + escapeHtml(value) + "</b><span>" +
      escapeHtml(label) + "</span></div>";
  }

  function topListHtml(title, entries) {
    if (!entries.length) return "";
    return '<div class="analytics-top"><h3>' + escapeHtml(title) + "</h3><ol>" +
      entries.map(function (e) {
        return "<li><span>" + escapeHtml(e.label) + "</span><b>" +
          escapeHtml(e.count) + "</b></li>";
      }).join("") + "</ol></div>";
  }

  function dailyHtml(rows, showDevices) {
    if (!rows.length) return "";
    return '<div class="analytics-daily"><h3>آخر الأيام</h3>' +
      '<table><thead><tr><th>اليوم</th><th>زيارات</th>' +
      (showDevices ? "<th>أجهزة تقريبية</th>" : "") +
      "<th>ضغطات تثبيت</th><th>تثبيتات</th></tr></thead><tbody>" +
      rows.map(function (r) {
        return "<tr><td>" + escapeHtml(r.day) + "</td><td>" + escapeHtml(r.visits) +
          "</td>" + (showDevices
            ? "<td>" + escapeHtml(r.devices == null ? "—" : r.devices) + "</td>" : "") +
          "<td>" + escapeHtml(r.installClicks) + "</td><td>" +
          escapeHtml(r.installs) + "</td></tr>";
      }).join("") + "</tbody></table></div>";
  }

  function localSummaryHtml(local, note) {
    return '<p class="hint">' + escapeHtml(note) + "</p>" +
      '<div class="stats">' +
      statTile(local.visits, "زيارة (هذا الجهاز)") +
      statTile(local.installClicks, "ضغطة زر التثبيت") +
      statTile(local.installs, "تثبيت مكتمل") +
      statTile(local.placeViews, "مشاهدة معلم") +
      "</div>" +
      dailyHtml(recentDays(local.days, 14), false) +
      '<div class="analytics-tops">' +
      topListHtml("أكثر المعالم مشاهدة (هذا الجهاز)", topEntries(local.places, 10)) +
      topListHtml("أكثر المحافظات مشاهدة (هذا الجهاز)", topEntries(local.governorates, 10)) +
      "</div>";
  }

  function remoteSummaryHtml(summary) {
    var t = summary.totals || {};
    var daily = (summary.daily || []).map(function (r) {
      return {
        day: r.day, visits: r.visits || 0, devices: r.devices,
        installClicks: r.install_clicks || 0, installs: r.installs || 0
      };
    });
    var places = (summary.topPlaces || []).map(function (r) {
      return {
        label: (r.place_name || r.place_id || "") +
          (r.governorate ? " — " + r.governorate : ""),
        count: r.views || 0
      };
    });
    var govs = (summary.topGovernorates || []).map(function (r) {
      return { label: r.governorate || "", count: r.views || 0 };
    });
    return '<p class="hint">إحصائيات مجهولة من كل الزوار. «الأجهزة» تقريبية: معرّف عشوائي لكل جهاز/متصفح، لا هوية ولا موقع.</p>' +
      '<div class="stats">' +
      statTile(t.visits || 0, "زيارة") +
      statTile(t.devices || 0, "جهاز تقريبي") +
      statTile(t.install_clicks || 0, "ضغطة زر التثبيت") +
      statTile(t.installs || 0, "تثبيت مكتمل") +
      statTile(t.place_views || 0, "مشاهدة معلم") +
      "</div>" +
      dailyHtml(daily, true) +
      '<div class="analytics-tops">' +
      topListHtml("أكثر المعالم مشاهدة", places) +
      topListHtml("أكثر المحافظات مشاهدة", govs) +
      "</div>";
  }

  function mountAdmin(mount) {
    if (!mount) return;
    if (!client) {
      mount.innerHTML = localSummaryHtml(readLocal(),
        "الإحصائيات قيد التجهيز: لم تُفعَّل خدمة Supabase بعد، فالأرقام التالية عدّادات جهازك أنت فقط وليست إحصائيات الزوار. خطوة التفعيل الوحيدة في README (قسم الإحصائيات).");
      return;
    }
    mount.innerHTML = '<p class="hint">جارٍ تحميل الإحصائيات…</p>';
    client.summary().then(function (summary) {
      mount.innerHTML = remoteSummaryHtml(summary);
    }).catch(function () {
      mount.innerHTML = localSummaryHtml(readLocal(),
        "تعذر تحميل إحصائيات الزوار (تأكد من إنشاء جدول analytics_events وviews الإحصائيات في Supabase كما في README). الأرقام التالية عدّادات جهازك فقط.");
    });
  }
  api.mountAdmin = mountAdmin;

  var adminMount = document.getElementById("analyticsMount");
  if (adminMount) {
    /* Admin page: show statistics only; never count the owner's own
       panel visits or admin-app installs as visitor analytics. */
    mountAdmin(adminMount);
    return;
  }

  /* ----- Visitor tracking (home page only) ----- */

  /* One visit per browser session, so refreshes don't inflate counts. */
  if (!storageGet(global.sessionStorage, SESSION_KEY)) {
    storageSet(global.sessionStorage, SESSION_KEY, "1");
    track("visit");
  }

  var installBtn = document.getElementById("installBtn");
  if (installBtn) {
    installBtn.addEventListener("click", function () {
      track("install_click");
    });
  }

  global.addEventListener("appinstalled", function () {
    /* Once per device: reinstalls after clearing site data may recount,
       which is why installs are a floor, not an exact census. */
    if (storageGet(global.localStorage, INSTALLED_KEY)) return;
    storageSet(global.localStorage, INSTALLED_KEY, dayKey());
    track("app_installed");
  });

  var seenPlaces = {};
  var seenGovernorates = {};

  function trackCard(card) {
    if (!card || !card.dataset || !card.dataset.id) return;
    var id = card.dataset.id;
    if (seenPlaces[id]) return;
    seenPlaces[id] = true;
    var title = card.querySelector("h3");
    var city = card.querySelector(".card-city");
    track("place_view", {
      placeId: id,
      placeName: title ? title.textContent : id,
      governorate: city ? city.textContent.replace("📍", "") : ""
    });
  }

  document.addEventListener("click", function (event) {
    if (!event.target.closest) return;
    if (event.target.closest("[data-fav]")) return;
    var chip = event.target.closest("#cityChips [data-city]");
    if (chip) {
      var gov = chip.dataset.city;
      if (gov && gov !== "كل المدن" && !seenGovernorates[gov]) {
        seenGovernorates[gov] = true;
        track("governorate_view", { governorate: gov });
      }
      return;
    }
    trackCard(event.target.closest(".card[data-id]"));
  });

  document.addEventListener("keydown", function (event) {
    if (event.key !== "Enter" && event.key !== " ") return;
    if (!event.target.closest) return;
    trackCard(event.target.closest(".card[data-id]"));
  });
})(typeof window !== "undefined" ? window : globalThis);
