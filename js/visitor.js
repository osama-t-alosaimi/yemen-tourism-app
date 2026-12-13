/* Yemen Tourism App — visitor location (nearest landmarks) and
   "what's new" notifications.
   Privacy: the location is used only on this device to sort landmarks
   by distance. It is never sent to any server, and there is no
   continuous tracking: one position fix per visit at most, only after
   the visitor taps the button (or previously enabled it).
   Notifications are local: on a later visit we compare the published
   dataVersion / landmark & hotel counts with the last visit stored on
   this device and show a local notification. Instant push while the
   app is closed needs a push server (see README). */
(function () {
  "use strict";

  const PREFS_KEY = "yemen-visitor-prefs";
  let prefs = readPrefs();
  let onLocationChange = null;

  function readPrefs() {
    try {
      return JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") || {};
    } catch (e) { return {}; }
  }
  function savePrefs() {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* private mode */ }
  }

  /* ---------- Distance ---------- */
  function distanceKm(aLat, aLng, bLat, bLng) {
    const R = 6371;
    const dLat = (bLat - aLat) * Math.PI / 180;
    const dLng = (bLng - aLng) * Math.PI / 180;
    const s = Math.sin(dLat / 2) ** 2 +
      Math.cos(aLat * Math.PI / 180) * Math.cos(bLat * Math.PI / 180) *
      Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
  }

  function placeDistanceKm(place) {
    if (!prefs.locationEnabled || prefs.lat == null || prefs.lng == null) return null;
    if (place.lat == null || place.lng == null) return null;
    return distanceKm(prefs.lat, prefs.lng, Number(place.lat), Number(place.lng));
  }

  function distanceLabel(place) {
    const km = placeDistanceKm(place);
    if (km == null || !isFinite(km)) return "";
    if (km < 1) return "📍 على بعد " + Math.max(50, Math.round(km * 1000 / 50) * 50) + " م منك";
    if (km < 10) return "📍 على بعد " + km.toFixed(1) + " كم منك";
    return "📍 على بعد " + Math.round(km) + " كم منك";
  }

  function locationActive() {
    return Boolean(prefs.locationEnabled && prefs.lat != null && prefs.lng != null);
  }

  /* ---------- Banner ---------- */
  function bannerEl() { return document.getElementById("visitorBanner"); }

  function renderBanner(message) {
    const el = bannerEl();
    if (!el) return;
    const locOn = locationActive();
    const notifSupported = "Notification" in window;
    const notifOn = notifSupported && Notification.permission === "granted";
    const showLocAsk = !locOn && !prefs.locationDismissed;
    const showNotifAsk = notifSupported && !notifOn &&
      Notification.permission !== "denied" && !prefs.notificationsDismissed;
    if (!locOn && !showLocAsk && !showNotifAsk && !notifOn && !message) {
      el.classList.add("hidden");
      el.innerHTML = "";
      return;
    }
    el.classList.remove("hidden");
    el.innerHTML =
      (message ? '<p class="visitor-msg">' + message + "</p>" : "") +
      (locOn
        ? '<div class="visitor-row"><span>📍 موقعك مفعّل' +
          (prefs.locationName ? " (" + prefs.locationName + ")" : "") +
          ' — نعرض الأقرب إليك أولاً، وموقعك لا يغادر جهازك.</span>' +
          '<span class="visitor-actions">' +
          (prefs.lat != null
            ? '<a class="btn ghost small" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' +
              prefs.lat + "," + prefs.lng + '">موقعي على الخريطة</a>' : "") +
          '<button type="button" class="btn ghost small" id="visitorLocOff">إيقاف الموقع</button></span></div>'
        : showLocAsk
          ? '<div class="visitor-row"><span>📍 حدّد موقعك لنعرض لك أقرب المعالم والفنادق إليك. موقعك يبقى في جهازك ولا يُرسل لأي خادم.</span>' +
            '<span class="visitor-actions"><button type="button" class="btn gold small" id="visitorLocBtn">حدد موقعي</button>' +
            '<select id="visitorLocPick" class="btn ghost small" aria-label="اختر محافظتك">' +
            '<option value="">أو اختر محافظتك</option>' +
            [["صنعاء",15.369,44.191],["إب",13.966,44.183],["عدن",12.785,45.018],
             ["تعز",13.579,44.020],["الحديدة",14.798,42.954],["حضرموت",14.537,49.129],
             ["مأرب",15.462,45.325],["سقطرى",12.463,53.823],["ذمار",14.542,44.405],
             ["عمران",15.659,43.944],["حجة",15.694,43.602],["صعدة",16.940,43.763]]
              .map((c) => '<option value="' + c[1] + "," + c[2] + "," + c[0] + '">' + c[0] + "</option>").join("") +
            "</select>" +
            '<button type="button" class="btn ghost small" id="visitorLocLater">لاحقاً</button></span></div>'
          : "") +
      (showNotifAsk
        ? '<div class="visitor-row"><span>🔔 فعّل الإشعارات ليصلك تنبيه عند إضافة معالم أو فنادق جديدة.</span>' +
          '<span class="visitor-actions"><button type="button" class="btn gold small" id="visitorNotifBtn">فعّل الإشعارات</button>' +
          '<button type="button" class="btn ghost small" id="visitorNotifLater">لاحقاً</button></span></div>'
        : notifOn
          ? '<div class="visitor-row"><span>🔔 الإشعارات مفعّلة.</span>' +
            '<button type="button" class="btn gold small" id="visitorNotifTest">جرّب الإشعار</button></div>'
          : "");
    const locBtn = document.getElementById("visitorLocBtn");
    if (locBtn) locBtn.addEventListener("click", requestLocation);
    const locPick = document.getElementById("visitorLocPick");
    if (locPick) locPick.addEventListener("change", () => {
      const parts = locPick.value.split(",");
      if (parts.length !== 3) return;
      prefs.lat = Number(parts[0]);
      prefs.lng = Number(parts[1]);
      prefs.locationName = parts[2];
      prefs.locationEnabled = true;
      prefs.locationDismissed = false;
      savePrefs(); renderBanner();
      if (onLocationChange) onLocationChange();
    });
    const locLater = document.getElementById("visitorLocLater");
    if (locLater) locLater.addEventListener("click", () => {
      prefs.locationDismissed = true; savePrefs(); renderBanner();
    });
    const locOff = document.getElementById("visitorLocOff");
    if (locOff) locOff.addEventListener("click", () => {
      prefs.locationEnabled = false;
      delete prefs.lat; delete prefs.lng;
      prefs.locationDismissed = true;
      savePrefs(); renderBanner();
      if (onLocationChange) onLocationChange();
    });
    const notifBtn = document.getElementById("visitorNotifBtn");
    if (notifBtn) notifBtn.addEventListener("click", enableNotifications);
    const notifTest = document.getElementById("visitorNotifTest");
    if (notifTest) notifTest.addEventListener("click", () => {
      showLocalNotification("سياحة اليمن 🔔",
        "هذا إشعار تجريبي بصوت التطبيق الخاص. أهلاً بك في سياحة اليمن!");
    });
    const notifLater = document.getElementById("visitorNotifLater");
    if (notifLater) notifLater.addEventListener("click", () => {
      prefs.notificationsDismissed = true; savePrefs(); renderBanner();
    });
  }

  function requestLocation() {
    if (!("geolocation" in navigator)) {
      renderBanner("جهازك أو متصفحك لا يدعم تحديد الموقع.");
      return;
    }
    renderBanner("جارٍ تحديد موقعك…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        prefs.locationEnabled = true;
        prefs.locationDismissed = false;
        prefs.lat = pos.coords.latitude;
        prefs.lng = pos.coords.longitude;
        savePrefs();
        renderBanner();
        if (onLocationChange) onLocationChange();
      },
      () => {
        prefs.locationDismissed = true;
        savePrefs();
        renderBanner("لم نتمكن من تحديد موقعك. يمكنك تفعيل إذن الموقع من إعدادات المتصفح ثم المحاولة مجدداً.");
      },
      { timeout: 12000, maximumAge: 600000 }
    );
  }

  /* Previously enabled: refresh the fix once per visit, only if the
     browser permission is still granted (no surprise prompt). */
  async function refreshLocationIfGranted() {
    if (!locationActive() || !("geolocation" in navigator)) return;
    try {
      if (navigator.permissions && navigator.permissions.query) {
        const status = await navigator.permissions.query({ name: "geolocation" });
        if (status.state !== "granted") return;
      }
    } catch (e) { return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        prefs.lat = pos.coords.latitude;
        prefs.lng = pos.coords.longitude;
        savePrefs();
        if (onLocationChange) onLocationChange();
      },
      () => { /* keep last known position on this device */ },
      { timeout: 10000, maximumAge: 600000 }
    );
  }

  /* ---------- What's-new notifications ---------- */
  /* App notification chime (synthesized, inspired by the tone the
     owner chose: https://youtu.be/ByNW04d97PI). */
  function playNotificationChime() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      /* Calm exploratory chime: two soft bell notes, E5 then B5. */
      [659.25, 987.77].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        const t = ctx.currentTime + i * 0.22;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.28, t + 0.04);
        gain.gain.setTargetAtTime(0.0001, t + 0.15, 0.35);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 1.6);
      });
    } catch (e) { /* sound is optional */ }
    try { if (navigator.vibrate) navigator.vibrate([120, 60, 120]); } catch (e) {}
  }

  async function showLocalNotification(title, body) {
    playNotificationChime();
    if (!("Notification" in window) || Notification.permission !== "granted") return false;
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.ready;
        await reg.showNotification(title, {
          body, icon: "icons/icon-192.png", badge: "icons/icon-192.png",
          dir: "rtl", lang: "ar", tag: "yemen-tourism-new"
        });
        return true;
      }
    } catch (e) { /* fall through */ }
    try { new Notification(title, { body, icon: "icons/icon-192.png" }); return true; }
    catch (e) { return false; }
  }

  async function enableNotifications() {
    if (!("Notification" in window)) {
      renderBanner("جهازك أو متصفحك لا يدعم الإشعارات.");
      return;
    }
    let permission = Notification.permission;
    if (permission === "default") {
      try { permission = await Notification.requestPermission(); } catch (e) { /* noop */ }
    }
    if (permission === "granted") {
      prefs.notificationsDismissed = false;
      savePrefs();
      await showLocalNotification("سياحة اليمن",
        "تم تفعيل الإشعارات. سننبهك عند إضافة معالم أو فنادق جديدة.");
      renderBanner("🔔 الإشعارات مفعّلة. يصلك تنبيه عند إضافة جديد في التطبيق.");
    } else {
      prefs.notificationsDismissed = true;
      savePrefs();
      renderBanner("لم تُفعَّل الإشعارات. يمكنك تفعيلها لاحقاً من إعدادات المتصفح.");
    }
  }

  /* Compare with the last visit stored on this device. Returns the
     number of newly added landmarks+hotels (0 on first visit). */
  function checkWhatsNew(seedVersion, placesCount, hotelsCount) {
    const last = prefs.lastSeen;
    const current = {
      version: Number(seedVersion) || 0,
      places: Number(placesCount) || 0,
      hotels: Number(hotelsCount) || 0
    };
    prefs.lastSeen = current;
    savePrefs();
    if (!last) return 0;
    const added = Math.max(0, current.places - (last.places || 0)) +
      Math.max(0, current.hotels - (last.hotels || 0));
    if (added > 0 || current.version > (last.version || 0)) return added;
    return 0;
  }

  async function init(options) {
    onLocationChange = (options && options.onLocationChange) || null;
    renderBanner();
    refreshLocationIfGranted();
    const added = checkWhatsNew(options.seedVersion, options.placesCount, options.hotelsCount);
    if (added > 0) {
      const body = "أُضيف " + added + " جديد في سياحة اليمن منذ زيارتك الأخيرة. افتح التطبيق لاكتشافه.";
      const shown = await showLocalNotification("أُضيف جديد في سياحة اليمن ✨", body);
      if (!shown) renderBanner("✨ " + body);
    }
  }

  window.YemenVisitor = {
    init, distanceLabel, placeDistanceKm, locationActive,
    /* exposed for tests */
    _distanceKm: distanceKm, _checkWhatsNew: checkWhatsNew,
    _setPrefsForTest(p) { prefs = p || {}; }
  };
})();
