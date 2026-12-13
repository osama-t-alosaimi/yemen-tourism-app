/* Yemen Tourism App — home page */

const ALL_CITIES = "كل المدن";
/* Sanaa and Ibb are the starting focus, so they lead the city filter
   and the default ordering; other cities follow from the data itself. */
const PRIORITY_CITIES = ["صنعاء", "إب"];

const state = {
  places: [],
  /* Clear top-level split: landmarks and hotels are separate tabs. */
  section: "places",
  category: "الكل",
  city: ALL_CITIES,
  query: "",
  hotelSort: "featured",
  hotelMaxPrice: "",
  hotelMinRating: "",
  hotelAmenity: "",
  favorites: readFavorites()
};

const els = {
  placesTab: document.getElementById("placesTab"),
  hotelsTab: document.getElementById("hotelsTab"),
  placesTabCount: document.getElementById("placesTabCount"),
  hotelsTabCount: document.getElementById("hotelsTabCount"),
  cityChips: document.getElementById("cityChips"),
  chips: document.getElementById("chips"),
  search: document.getElementById("searchInput"),
  placesSection: document.getElementById("placesSection"),
  placesTitle: document.getElementById("placesTitle"),
  placesGrid: document.getElementById("placesGrid"),
  placesCount: document.getElementById("placesCount"),
  placesEmpty: document.getElementById("placesEmpty"),
  hotelsSection: document.getElementById("hotelsSection"),
  hotelsGrid: document.getElementById("hotelsGrid"),
  hotelsCount: document.getElementById("hotelsCount"),
  hotelsEmpty: document.getElementById("hotelsEmpty"),
  detailPage: document.getElementById("detailPage")
};

function isFavorite(id) {
  return state.favorites.includes(id);
}

function toggleFavorite(id) {
  if (isFavorite(id)) {
    state.favorites = state.favorites.filter((f) => f !== id);
    showToast("أُزيل من المفضلة");
  } else {
    state.favorites.push(id);
    showToast("أُضيف إلى المفضلة ♥");
  }
  saveFavorites(state.favorites);
  render();
}

function matchesQuery(place) {
  if (!state.query) return true;
  const haystack = [place.name, place.city, place.category, place.shortDescription, place.description,
    place.currency, place.bookingStatus, place.bookingStartDate]
    .join(" ")
    .toLowerCase();
  return haystack.includes(state.query.toLowerCase());
}

/* Cities present in the data: Sanaa and Ibb first (when present),
   then every other city in order of first appearance. Cities added
   later from the admin panel therefore appear in the filter by themselves. */
function sectionType() {
  return state.section === "hotels" ? "hotel" : "place";
}

function cityList() {
  const seen = [];
  state.places.filter((p) => p.type === sectionType()).forEach((p) => {
    const city = (p.city || "").trim();
    if (city && !seen.includes(city)) seen.push(city);
  });
  const priority = PRIORITY_CITIES.filter((c) => seen.includes(c));
  const rest = seen.filter((c) => !PRIORITY_CITIES.includes(c));
  return [ALL_CITIES].concat(priority, rest);
}

function cityRank(city) {
  const idx = PRIORITY_CITIES.indexOf((city || "").trim());
  return idx === -1 ? PRIORITY_CITIES.length : idx;
}

function googleRatingValue(place) {
  const match = String(place.googleRating || "").replace(",", ".").match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
}
const AMENITY_ICONS = [
  [/واي فاي|إنترنت|انترنت/, "📶"], [/فطور|إفطار/, "☕"], [/موقف/, "🅿️"],
  [/مسبح/, "🏊"], [/رياض|جيم|لياقة/, "🏋️"], [/سبا|ساونا|مساج/, "🧖"],
  [/مطعم/, "🍽️"], [/غسيل|مغسلة/, "🧺"], [/قاع|مؤتمر|اجتماع/, "🎤"],
  [/حديقة/, "🌿"], [/تكييف|مكيف/, "❄️"], [/خدمة غرف/, "🛎️"]
];
function amenityIcon(name) {
  const found = AMENITY_ICONS.find(([pattern]) => pattern.test(name));
  return found ? found[1] : "✓";
}
function nearestLandmarkFor(place) {
  if (place.nearestLandmark && place.nearestLandmark.name) return place.nearestLandmark;
  if (place.lat == null || place.lng == null) return null;
  let best = null;
  state.places.forEach((candidate) => {
    if (candidate.type !== "place" || candidate.lat == null || candidate.lng == null) return;
    const rad = Math.PI / 180;
    const dLat = (candidate.lat - place.lat) * rad;
    const dLng = (candidate.lng - place.lng) * rad;
    const a = Math.sin(dLat / 2) ** 2 +
      Math.cos(place.lat * rad) * Math.cos(candidate.lat * rad) * Math.sin(dLng / 2) ** 2;
    const distanceKm = 12742 * Math.asin(Math.sqrt(a));
    if (!best || distanceKm < best.distanceKm) {
      best = { id: candidate.id, name: candidate.name, distanceKm };
    }
  });
  return best;
}
function nearestLandmarkLabel(place) {
  const nearest = nearestLandmarkFor(place);
  if (!nearest) return "";
  const distance = nearest.distanceKm == null ? "" :
    " · " + Number(nearest.distanceKm).toLocaleString("ar", { maximumFractionDigits: 1 }) + " كم";
  return "🏛️ أقرب معلم: " + nearest.name + distance;
}

function filteredPlaces() {
  const results = state.places.filter((p) => {
    if (p.type !== sectionType()) return false;
    if (!matchesQuery(p)) return false;
    if (state.city !== ALL_CITIES && (p.city || "").trim() !== state.city) return false;
    if (state.section === "hotels") {
      if (state.hotelMaxPrice && !(Number(p.pricePerNight) > 0 &&
          Number(p.pricePerNight) <= Number(state.hotelMaxPrice))) return false;
      if (state.hotelMinRating && !(googleRatingValue(p) >= Number(state.hotelMinRating))) return false;
      if (state.hotelAmenity && !(p.amenities || []).some((a) => a.includes(state.hotelAmenity))) return false;
    }
    if (state.category === "الكل") return true;
    if (state.category === "المفضلة") return isFavorite(p.id);
    return p.category === state.category;
  });
  /* Default order: Sanaa first, then Ibb, then the rest of Yemen;
     featured items lead within each city group, data order otherwise. */
  const located = window.YemenVisitor && window.YemenVisitor.locationActive();
  const hotelSort = state.section === "hotels" ? state.hotelSort : "featured";
  return results
    .map((p, i) => ({ p, i }))
    .sort((a, b) => {
      if (hotelSort === "priceAsc" || hotelSort === "priceDesc") {
        const pa = Number(a.p.pricePerNight) || null;
        const pb = Number(b.p.pricePerNight) || null;
        if (pa != null && pb != null && pa !== pb) {
          return hotelSort === "priceAsc" ? pa - pb : pb - pa;
        }
        if (pa != null && pb == null) return -1;
        if (pa == null && pb != null) return 1;
      }
      if (hotelSort === "rating") {
        const ra = googleRatingValue(a.p), rb = googleRatingValue(b.p);
        if (ra != null && rb != null && ra !== rb) return rb - ra;
        if (ra != null && rb == null) return -1;
        if (ra == null && rb != null) return 1;
      }
      if (located || hotelSort === "nearest") {
        const da = window.YemenVisitor.placeDistanceKm(a.p);
        const db = window.YemenVisitor.placeDistanceKm(b.p);
        if (da != null && db != null && da !== db) return da - db;
        if (da != null && db == null) return -1;
        if (da == null && db != null) return 1;
      }
      return cityRank(a.p.city) - cityRank(b.p.city) ||
        Number(b.p.featured) - Number(a.p.featured) ||
        a.i - b.i;
    })
    .map((entry) => entry.p);
}

function mediaHtml(place, cssClass, width, srcOverride, imgId) {
  const letter = escapeHtml((place.name || "ي").trim().charAt(0) || "ي");
  const src = srcOverride || place.image;
  /* Cards load a 480px-wide thumb (~1.5 MiB for all 21 images instead of
     ~4.4 MiB at 900px); the details dialog keeps the full stored image. */
  const img = src
    ? '<img' + (imgId ? ' id="' + escapeHtml(imgId) + '"' : "") +
      ' src="' + escapeHtml(imageAtWidth(src, width || 480)) +
      '" alt="' + escapeHtml(place.name) +
      '" loading="lazy" decoding="async" onerror="this.remove()">'
    : "";
  const hotelClass = place.type === "hotel" ? " hotel-media" : "";
  return '<div class="' + cssClass + hotelClass + '">' +
    '<span class="fallback-letter" aria-hidden="true">' + letter + "</span>" + img + "</div>";
}

function hotelFactsHtml(place, cssClass) {
  const price = hotelPriceLabel(place);
  const booking = hotelBookingLabel(place);
  const roomsCount = Array.isArray(place.rooms) ? place.rooms.length : 0;
  if (!price && !booking && !place.googleRating && !roomsCount) return "";
  return '<div class="' + cssClass + '">' +
    (place.googleRating ? '<span>⭐ تقييم جوجل: ' + escapeHtml(place.googleRating) + "</span>" : "") +
    (roomsCount ? '<span>🛏️ ' + roomsCount + " أنواع غرف وشقق</span>" : "") +
    (price ? '<span>💰 ' + escapeHtml(price) + "</span>" : "") +
    (booking ? '<span>🗓️ ' + escapeHtml(booking) + "</span>" : "") +
    "</div>";
}

function hotelAmenitiesHtml(place, limit) {
  const amenities = Array.isArray(place.amenities) ? place.amenities : [];
  if (!amenities.length) return "";
  const shown = limit ? amenities.slice(0, limit) : amenities;
  const more = limit && amenities.length > limit
    ? '<span class="amenity-chip more">+' + (amenities.length - limit) + "</span>" : "";
  return '<div class="amenity-list">' + shown.map((name) =>
    '<span class="amenity-chip"><span aria-hidden="true">' + amenityIcon(name) +
    "</span>" + escapeHtml(name) + "</span>").join("") + more + "</div>";
}
function hotelSummaryHtml(place) {
  if (place.type !== "hotel") return "";
  const rating = googleRatingValue(place);
  const nearest = nearestLandmarkLabel(place);
  const stars = place.starRating ? "★".repeat(place.starRating) : "";
  return '<section class="hotel-summary">' +
    (rating != null ? '<div class="google-rating-badge"><strong>' +
      rating.toLocaleString("ar", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) +
      '</strong><span>تقييم جوجل<br>' + escapeHtml(place.googleRating) + "</span></div>" : "") +
    '<div class="hotel-summary-main">' +
      (stars ? '<span class="hotel-stars" aria-label="' + place.starRating + ' نجوم">' + stars + "</span>" : "") +
      (nearest ? '<span>' + escapeHtml(nearest) + "</span>" : "") +
      (place.shortDescription ? '<span>' + escapeHtml(place.shortDescription) + "</span>" : "") +
    "</div></section>" +
    (place.amenities && place.amenities.length
      ? '<section class="hotel-amenities"><h3>المرافق والخدمات</h3>' +
        hotelAmenitiesHtml(place) + "</section>" : "");
}

/* Hotel rooms/units: each room has its own price and availability,
   updated by the hotel; booked rooms show as محجوزة. */
function hotelRoomsHtml(place) {
  const rooms = Array.isArray(place.rooms) ? place.rooms : [];
  if (place.type !== "hotel" || !rooms.length) return "";
  const contact = (place.contact || "").trim();
  const wa = contact.replace(/[^\d]/g, "");
  return '<section class="hotel-rooms"><h3>الغرف والشقق</h3>' +
    rooms.map((room) => {
      const available = room.available !== false;
      const price = room.price
        ? Number(room.price).toLocaleString("ar") + " " + (room.currency || place.currency || "ر.ي") + " / ليلة"
        : "السعر عند التواصل";
      const bookBtn = available
        ? '<button type="button" class="btn gold small" data-book-room="' +
          escapeHtml(room.name) + '">احجز</button>'
        : "";
      return '<div class="room-card' + (available ? "" : " booked") + '">' +
        '<div class="room-info"><strong>' + escapeHtml(room.name) + "</strong>" +
        (room.capacity ? '<span>👥 تتسع لـ ' + escapeHtml(room.capacity) + "</span>" : "") +
        '<span class="room-price">💰 ' + escapeHtml(price) + "</span></div>" +
        '<span class="room-status ' + (available ? "ok" : "no") + '">' +
        (available ? "متاحة" : "محجوزة") + "</span>" + bookBtn + "</div>";
    }).join("") +
    '<form class="booking-form hidden" id="bookingForm">' +
      '<h4 id="bookingTitle">طلب حجز</h4>' +
      '<label>اسمك<input id="bkName" required placeholder="الاسم الكامل"></label>' +
      '<label>رقم جوالك<input id="bkPhone" required inputmode="tel" placeholder="7xxxxxxxx"></label>' +
      '<label>تاريخ الوصول<input id="bkDate" type="date" required></label>' +
      '<label>عدد الليالي<input id="bkNights" type="number" min="1" value="1" required></label>' +
      '<label>عدد الضيوف<input id="bkGuests" type="number" min="1" value="2" required></label>' +
      '<button type="submit" class="btn gold">إرسال طلب الحجز للفندق</button>' +
      '<p class="booking-note">يصل طلبك للفندق عبر واتساب، ويتواصلون معك للتأكيد.</p>' +
    "</form></section>";
}

/* Booking: visitor request goes to the hotel on WhatsApp so they can
   confirm with the guest directly (the link between app and hotel). */
function mountBooking(place) {
  const form = document.getElementById("bookingForm");
  if (!form) return;
  let roomName = "";
  document.querySelectorAll("[data-book-room]").forEach((btn) => {
    btn.addEventListener("click", () => {
      roomName = btn.dataset.bookRoom;
      document.getElementById("bookingTitle").textContent = "طلب حجز: " + roomName;
      form.classList.remove("hidden");
      form.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const wa = (place.contact || "").replace(/[^\d]/g, "");
    const msg =
      "السلام عليكم، طلب حجز جديد من تطبيق سياحة اليمن 🏨\n" +
      "الفندق: " + place.name + "\nالغرفة: " + roomName + "\n" +
      "الاسم: " + document.getElementById("bkName").value.trim() + "\n" +
      "الجوال: " + document.getElementById("bkPhone").value.trim() + "\n" +
      "الوصول: " + document.getElementById("bkDate").value + "\n" +
      "الليالي: " + document.getElementById("bkNights").value + "\n" +
      "الضيوف: " + document.getElementById("bkGuests").value + "\n" +
      "بانتظار تأكيدكم، شكراً لكم.";
    /* Keep the booking in the visitor's account page. */
    try {
      const bookings = JSON.parse(localStorage.getItem("yt-bookings") || "[]");
      bookings.unshift({
        hotel: place.name, room: roomName,
        date: document.getElementById("bkDate").value,
        nights: document.getElementById("bkNights").value,
        guests: document.getElementById("bkGuests").value,
        status: "بانتظار تأكيد الفندق", at: new Date().toISOString()
      });
      localStorage.setItem("yt-bookings", JSON.stringify(bookings.slice(0, 30)));
    } catch (e) { /* storage optional */ }
    if (wa) window.open("https://wa.me/" + wa + "?text=" + encodeURIComponent(msg), "_blank");
  });
}

function cardHtml(place) {
  const fav = isFavorite(place.id);
  if (place.type === "hotel") {
    const price = hotelPriceLabel(place);
    const rating = googleRatingValue(place);
    const nearest = nearestLandmarkLabel(place);
    return '<article class="card hotel-card" data-id="' + escapeHtml(place.id) +
      '" tabindex="0" role="button" aria-label="' + escapeHtml(place.name) + '">' +
      mediaHtml(place, "card-media hotel-card-media", 900) +
      '<span class="badge">فندق</span>' +
      (rating != null ? '<span class="hotel-card-rating">★ ' +
        rating.toLocaleString("ar", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) +
        "<small>جوجل</small></span>" : "") +
      '<button class="fav-btn' + (fav ? " is-fav" : "") + '" data-fav="' + escapeHtml(place.id) +
        '" aria-label="المفضلة" title="المفضلة">' + (fav ? "♥" : "♡") + "</button>" +
      '<div class="hotel-card-body"><div class="hotel-card-title"><h3>' + escapeHtml(place.name) + "</h3>" +
      (place.starRating ? '<span class="hotel-stars">' + "★".repeat(place.starRating) + "</span>" : "") + "</div>" +
      '<span class="hotel-card-city">📍 ' + escapeHtml(place.city) + "</span>" +
      (nearest ? '<span class="hotel-card-nearest">' + escapeHtml(nearest) + "</span>" : "") +
      hotelAmenitiesHtml(place, 4) +
      '<div class="hotel-card-foot"><span>' +
        (place.rooms && place.rooms.length ? "🛏️ " + place.rooms.length + " أنواع غرف" : "تفاصيل الإقامة") +
        '</span><strong>' + escapeHtml(price || "السعر عند التواصل") + "</strong></div>" +
      "</div></article>";
  }
  const badge = place.type === "hotel" ? "فندق" : place.category;
  const price = place.type === "hotel" ? hotelPriceLabel(place) : "";
  return (
    '<article class="card tile-card" data-id="' + escapeHtml(place.id) + '" tabindex="0" role="button" aria-label="' +
      escapeHtml(place.name) + '">' +
      mediaHtml(place, "card-media tile-media", 320) +
      '<span class="badge">' + escapeHtml(badge) + "</span>" +
      '<button class="fav-btn' + (fav ? " is-fav" : "") + '" data-fav="' + escapeHtml(place.id) +
        '" aria-label="المفضلة" title="المفضلة">' + (fav ? "♥" : "♡") + "</button>" +
      '<div class="card-body tile-body">' +
        "<h3>" + escapeHtml(place.name) + "</h3>" +
        '<span class="card-city">📍 ' + escapeHtml(place.city) + "</span>" +
        (window.YemenVisitor && window.YemenVisitor.distanceLabel(place)
          ? '<span class="tile-distance">' + escapeHtml(window.YemenVisitor.distanceLabel(place)) + "</span>" : "") +
        (price ? '<span class="tile-price">💰 ' + escapeHtml(price) + "</span>" : "") +
      "</div>" +
    "</article>"
  );
}

function renderCityChips() {
  const cities = cityList();
  if (!cities.includes(state.city)) state.city = ALL_CITIES;
  els.cityChips.innerHTML = cities.map((city) =>
    '<button class="chip' + (city === state.city ? " active" : "") +
    '" data-city="' + escapeHtml(city) + '">' +
    (city === ALL_CITIES ? "📍 " : "") + escapeHtml(city) + "</button>"
  ).join("");
}

function sectionCategories() {
  /* Hotel tab: landmark categories do not apply, only all/favorites. */
  return state.section === "hotels"
    ? ["الكل", "المفضلة"]
    : CATEGORIES.filter((cat) => cat !== "فنادق");
}

function renderChips() {
  if (!sectionCategories().includes(state.category)) state.category = "الكل";
  els.chips.innerHTML = sectionCategories().map((cat) =>
    '<button class="chip' + (cat === state.category ? " active" : "") +
    '" data-cat="' + escapeHtml(cat) + '">' + escapeHtml(cat) + "</button>"
  ).join("");
}

function renderTabs() {
  const totalPlaces = state.places.filter((p) => p.type === "place").length;
  const totalHotels = state.places.filter((p) => p.type === "hotel").length;
  els.placesTabCount.textContent = totalPlaces ? totalPlaces + " معلم" : "";
  els.hotelsTabCount.textContent = totalHotels ? totalHotels + " فندق" : "";
  [els.placesTab, els.hotelsTab].forEach((tab) => {
    const active = tab.dataset.section === state.section;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  });
  els.search.placeholder = state.section === "hotels"
    ? "ابحث عن فندق أو مدينة…"
    : "ابحث عن معلم أو مدينة…";
}

function render() {
  renderTabs();
  renderCityChips();
  renderChips();
  /* Governorate profile card follows the selected city (landmarks only). */
  if (window.YemenGovernorates && window.YemenGovernorates.renderCard) {
    window.YemenGovernorates.renderCard(
      state.section === "places" && state.city !== ALL_CITIES ? state.city : null
    );
  }
  const results = filteredPlaces();
  const showPlaces = state.section === "places";
  const showHotels = state.section === "hotels";

  els.placesSection.classList.toggle("hidden", !showPlaces);
  els.hotelsSection.classList.toggle("hidden", !showHotels);

  if (showPlaces) {
    els.placesTitle.textContent =
      state.category === "المفضلة" ? "معالمي المفضلة" :
      state.category !== "الكل" ? state.category :
      state.city !== ALL_CITIES ? "معالم " + state.city :
      window.YemenVisitor && window.YemenVisitor.locationActive() ? "الأقرب إليك" :
      "المعالم السياحية";
    els.placesGrid.innerHTML = results.map(cardHtml).join("");
    els.placesCount.textContent = results.length ? results.length + " معلم" : "";
    els.placesEmpty.textContent = state.category === "المفضلة" && !state.query
      ? "لا توجد معالم في المفضلة بعد. اضغط القلب على أي معلم لإضافته."
      : "لا توجد معالم مطابقة. جرّب كلمة بحث أخرى أو غيّر المدينة أو التصنيف.";
    els.placesEmpty.classList.toggle("hidden", results.length > 0);
    /* Smart search: a searched landmark missing from the app can be
       fetched live from Arabic Wikipedia and saved on this device. */
    const smartMount = document.getElementById("smartSearchMount");
    if (smartMount) {
      if (!results.length && state.query && window.YemenFeatures) {
        if (smartMount.dataset.query !== state.query) {
          smartMount.dataset.query = state.query;
          window.YemenFeatures.mountSmartSearch(smartMount, state.query, (place) => {
            if (state.places.some((p) => p.id === place.id)) return false;
            state.places = state.places.concat([normalizePlace(place, state.places.length)]);
            try { saveLocalPlaces(state.places); } catch (e) { /* quota: keep in-memory */ }
            render();
            return true;
          });
        }
      } else {
        smartMount.innerHTML = "";
        delete smartMount.dataset.query;
      }
    }
  } else {
    els.hotelsGrid.innerHTML = results.map(cardHtml).join("");
    els.hotelsCount.textContent = results.length ? results.length + " فندق" : "";
    const anyHotels = state.places.some((p) => p.type === "hotel");
    els.hotelsEmpty.textContent = !anyHotels
      ? "لا توجد فنادق مضافة بعد، وستظهر هنا عند توفرها."
      : state.category === "المفضلة" && !state.query
        ? "لا توجد فنادق في المفضلة بعد. اضغط القلب على أي فندق لإضافته."
        : "لا توجد فنادق مطابقة لبحثك أو للمدينة المختارة حالياً.";
    els.hotelsEmpty.classList.toggle("hidden", results.length > 0);
  }
}

function switchSection(section) {
  if (state.section === section) return;
  state.section = section;
  state.category = "الكل";
  /* Keep the city only if it exists in the newly selected section. */
  if (!cityList().includes(state.city)) state.city = ALL_CITIES;
  render();
}

/* ---- Full detail page (replaces the old small dialog) ---- */
const SECTION_ICONS = {
  founded: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  history: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h13a1 1 0 0 1 1 1v15H6a1 1 0 0 1-1-1z"/><path d="M5 17a1 1 0 0 1 1-1h13"/><path d="M9 8h6"/></svg>',
  architecture: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 21V8l2.5-3L12 8l2.5-3L17 8v13"/><path d="M4 21h16"/><path d="M10 21v-5a2 2 0 0 1 4 0v5"/></svg>',
  significance: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-2.9-5.4 2.9 1.1-6L3.2 9.4l6.1-.8z"/></svg>',
  facts: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4.5" cy="6" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="18" r="1" fill="currentColor"/></svg>',
  sources: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 1 0-6-6l-1.5 1.5"/><path d="M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 1 0 6 6L12.5 17.5"/></svg>'
};

function detailSection(icon, title, bodyHtml) {
  if (!bodyHtml) return "";
  return '<section class="detail-section"><h3><span class="detail-section-icon">' +
    SECTION_ICONS[icon] + "</span>" + title + "</h3>" + bodyHtml + "</section>";
}

function galleryPageHtml(place) {
  const images = placeImages(place);
  if (!images.length) {
    return '<div class="detail-gallery detail-gallery-empty">' +
      mediaHtml(place, "detail-slide-media", 900) + "</div>";
  }
  const slides = images.map((src, i) =>
    '<div class="detail-slide">' +
      '<img src="' + escapeHtml(imageAtWidth(src, 1600)) + '" alt="' +
        escapeHtml(place.name) + " — صورة " + (i + 1) + '" ' +
        (i === 0 ? 'fetchpriority="high"' : 'loading="lazy"') +
        ' decoding="async" onerror="this.remove()">' +
      '<span class="fallback-letter" aria-hidden="true">' +
        escapeHtml((place.name || "ي").trim().charAt(0)) + "</span>" +
    "</div>").join("");
  const dots = images.length > 1
    ? '<div class="gallery-dots">' + images.map((_, i) =>
        '<button type="button" class="gallery-dot' + (i === 0 ? " active" : "") +
        '" data-dot="' + i + '" aria-label="الصورة ' + (i + 1) + '"></button>').join("") + "</div>"
    : "";
  const arrows = images.length > 1
    ? '<button type="button" class="gallery-arrow prev" id="galleryPrev" aria-label="الصورة السابقة">›</button>' +
      '<button type="button" class="gallery-arrow next" id="galleryNext" aria-label="الصورة التالية">‹</button>'
    : "";
  const thumbs = images.length > 1
    ? '<div class="gallery-thumbs" aria-label="معرض الصور">' + images.map((src, i) =>
        '<button type="button" class="gallery-thumb' + (i === 0 ? " active" : "") +
        '" data-thumb="' + i + '" aria-label="عرض الصورة ' + (i + 1) + '">' +
        '<img src="' + escapeHtml(imageAtWidth(src, 240)) + '" alt="" loading="lazy" decoding="async">' +
        "</button>").join("") + "</div>"
    : "";
  return '<div class="detail-gallery">' +
    '<div class="detail-gallery-track" id="galleryTrack" dir="ltr">' + slides + "</div>" +
    arrows +
    '<span class="gallery-counter" id="galleryCounter">1 / ' + images.length + "</span>" +
    dots + "</div>" + thumbs;
}

function creditsHtml(place) {
  /* Compact fallback only if source-badges.js failed to load: never a
     big link list. Photo credits stay one small line. */
  const credits = (place.imageCredits || []).filter((c) => c.author || c.license);
  if (credits.length) {
    const seen = new Set();
    const parts = [];
    credits.forEach((c) => {
      const label = (c.author || "Wikimedia Commons") + (c.license ? " · " + c.license : "");
      if (!seen.has(label)) { seen.add(label); parts.push(label); }
    });
    return '<p class="image-source">مصادر الصور وتراخيصها: ' +
      escapeHtml(parts.join("، ")) + "</p>";
  }
  if (!place.imageSource) return "";
  return /^https?:\/\//i.test(place.imageSource)
    ? '<p class="image-source">مصدر الصورة: <a href="' + escapeHtml(place.imageSource) +
      '" target="_blank" rel="noopener">Wikimedia Commons</a></p>'
    : '<p class="image-source">مصدر الصور: ' + escapeHtml(place.imageSource) + "</p>";
}

function socialLinksHtml(place) {
  const links = (place.socialLinks || []).filter((s) => /^https:\/\//i.test(s.url || ""));
  if (!links.length) return "";
  const cards = links.map((s) => {
    const handle = /(?:^|\s)@([A-Za-z0-9._]+)\s*$/.exec(s.author || "");
    const isInstagram = /^https:\/\/(www\.)?instagram\.com\//.test(s.url || "");
    const author = !s.author ? "" : handle && isInstagram
      ? '<a class="social-author social-author-link" href="https://www.instagram.com/' +
        escapeHtml(handle[1]) + '/" target="_blank" rel="noopener">بقلم ' +
        escapeHtml(s.author) + "</a>"
      : '<span class="social-author">بقلم ' + escapeHtml(s.author) + "</span>";
    return '<div class="social-card">' +
      '<a class="social-post-link" href="' + escapeHtml(s.url) + '" target="_blank" rel="noopener">' +
        '<span class="social-platform">' + escapeHtml(s.platform || "منشور") + "</span>" +
        '<span class="social-title">' + escapeHtml(s.title || place.name) + "</span>" +
      "</a>" + author + "</div>";
  }).join("");
  return '<section class="detail-section social-section"><h3>' +
    '<span class="detail-section-icon">' + SECTION_ICONS.sources + "</span>" +
    "شاهدها على إنستغرام وفيسبوك</h3>" +
    '<p class="social-note">منشورات حقيقية من مصورين وزوار، تفتح في حسابات أصحابها الأصلية.</p>' +
    '<div class="social-cards">' + cards + "</div></section>";
}

let detailOpen = false;
function closeDetails() {
  if (!detailOpen) return;
  detailOpen = false;
  if (window.YemenFeatures) window.YemenFeatures.stopSpeech();
  els.detailPage.classList.add("hidden");
  els.detailPage.innerHTML = "";
  document.body.classList.remove("detail-open");
}
window.addEventListener("popstate", closeDetails);

function openDetails(place) {
  const fav = isFavorite(place.id);
  const isHotel = place.type === "hotel";
  const contactBtn = place.contact
    ? '<a class="btn gold" href="tel:' + escapeHtml(place.contact.replace(/\s+/g, "")) +
      '">📞 ' + escapeHtml(place.contact) + "</a>"
    : "";
  const archTitle = ["طبيعة", "سواحل وشواطئ", "منتزهات وحدائق"].includes(place.category)
    ? "طبيعته ومكوناته" : "عمارته ومكوناته";
  const rich = isHotel ? "" :
    detailSection("founded", "متى بُني؟",
      place.founded ? "<p>" + escapeHtml(place.founded) + "</p>" : "") +
    detailSection("history", "قصته عبر التاريخ",
      place.history ? "<p>" + escapeHtml(place.history) + "</p>" : "") +
    detailSection("architecture", archTitle,
      place.architecture ? "<p>" + escapeHtml(place.architecture) + "</p>" : "") +
    detailSection("significance", "أهميته التراثية",
      place.significance ? "<p>" + escapeHtml(place.significance) + "</p>" : "") +
    detailSection("facts", "حقائق سريعة",
      place.facts && place.facts.length
        ? '<ul class="facts-list">' + place.facts.map((f) =>
            "<li>" + escapeHtml(f) + "</li>").join("") + "</ul>"
        : "") +
    ""; /* Sources render as badges at the very end of the page. */

  els.detailPage.innerHTML =
    '<div class="detail-topbar"><button type="button" class="btn ghost small" id="detailBack">→ رجوع</button>' +
      '<span class="detail-topbar-title">' + escapeHtml(place.name) + "</span></div>" +
    galleryPageHtml(place) +
    '<div class="detail-body wrap">' +
      "<h2>" + escapeHtml(place.name) + "</h2>" +
      '<div class="details-meta">' +
        '<span class="meta-pill">📍 ' + escapeHtml(place.city) + "</span>" +
        '<span class="meta-pill">' + escapeHtml(isHotel ? "فندق" : place.category) + "</span>" +
        (window.YemenVisitor && window.YemenVisitor.distanceLabel(place)
          ? '<span class="meta-pill">' + escapeHtml(window.YemenVisitor.distanceLabel(place)) + "</span>" : "") +
      "</div>" +
      '<p class="details-desc">' + escapeHtml(place.description) + "</p>" +
      hotelSummaryHtml(place) +
      hotelFactsHtml(place, "hotel-facts details-facts") +
      hotelRoomsHtml(place) +
      '<div class="details-actions">' +
        '<a class="btn" href="' + escapeHtml(mapLink(place)) + '" target="_blank" rel="noopener">🗺️ الموقع على الخريطة</a>' +
        contactBtn +
        '<button class="btn ghost" id="detailFav">' + (fav ? "♥ في المفضلة — اكتب تعليقك" : "♡ أضف للمفضلة وعلّق") + "</button>" +
      "</div>" +
      (isHotel || !window.YemenFeatures ? "" : window.YemenFeatures.speechHtml()) +
      rich +
      (isHotel || !window.YemenFeatures ? "" : window.YemenFeatures.videosHtml(place)) +
      socialLinksHtml(place) +
      /* Visitor comments belong to landmarks (as requested); hotel pages
         keep their booking/contact layout unchanged. */
      '<div id="commentsMount"></div>' +
      /* Trusted sources last of all: small badges, content first. */
      (window.YemenSources
        ? window.YemenSources.badgesHtml(place.sources, place.imageCredits)
        : creditsHtml(place)) +
    "</div>";

  detailOpen = true;
  els.detailPage.classList.remove("hidden");
  els.detailPage.scrollTop = 0;
  document.body.classList.add("detail-open");
  try { history.pushState({ detail: place.id }, ""); } catch (e) { /* file:// */ }

  if (!isHotel && window.YemenFeatures) window.YemenFeatures.mountSpeech(place);
  document.getElementById("detailBack").addEventListener("click", () => {
    closeDetails();
    try { history.back(); } catch (e) { /* noop */ }
  });
  /* Comments unlock for signed-in visitors who pressed the heart. */
  let commentsView = null;
  mountBooking(place);
  const commentsMount = document.getElementById("commentsMount");
  if (commentsMount && window.YemenComments && window.YemenComments.mount) {
    commentsView = window.YemenComments.mount(commentsMount, place, {
      isFavorite: () => isFavorite(place.id)
    });
  }

  document.getElementById("detailFav").addEventListener("click", () => {
    toggleFavorite(place.id);
    const btn = document.getElementById("detailFav");
    if (btn) btn.textContent = isFavorite(place.id) ? "♥ في المفضلة — اكتب تعليقك" : "♡ أضف للمفضلة وعلّق";
    if (commentsView) commentsView.refresh();
    if (isFavorite(place.id) && commentsMount) {
      commentsMount.scrollIntoView({ behavior: "smooth", block: "start" });
      const box = commentsMount.querySelector("textarea");
      if (box) setTimeout(() => box.focus({ preventScroll: true }), 450);
    }
  });

  const track = document.getElementById("galleryTrack");
  if (track) {
    const total = placeImages(place).length;
    const counter = document.getElementById("galleryCounter");
    const dots = els.detailPage.querySelectorAll(".gallery-dot");
    const thumbs = els.detailPage.querySelectorAll(".gallery-thumb");
    const goTo = (i) => track.scrollTo({ left: i * track.clientWidth, behavior: "smooth" });
    track.addEventListener("scroll", () => {
      const i = Math.min(total - 1, Math.max(0, Math.round(track.scrollLeft / track.clientWidth)));
      if (counter) counter.textContent = (i + 1) + " / " + total;
      dots.forEach((d, di) => d.classList.toggle("active", di === i));
      thumbs.forEach((d, di) => d.classList.toggle("active", di === i));
    }, { passive: true });
    dots.forEach((d) => d.addEventListener("click", () => goTo(Number(d.dataset.dot))));
    thumbs.forEach((d) => d.addEventListener("click", () => goTo(Number(d.dataset.thumb))));
    const prev = document.getElementById("galleryPrev");
    const next = document.getElementById("galleryNext");
    const current = () => Math.round(track.scrollLeft / track.clientWidth);
    if (prev) prev.addEventListener("click", () => goTo(Math.max(0, current() - 1)));
    if (next) next.addEventListener("click", () => goTo(Math.min(total - 1, current() + 1)));
  }
}

[els.placesTab, els.hotelsTab].forEach((tab) => {
  tab.addEventListener("click", () => switchSection(tab.dataset.section));
});

els.cityChips.addEventListener("click", (event) => {
  const btn = event.target.closest("[data-city]");
  if (!btn) return;
  state.city = btn.dataset.city;
  render();
  startHeroSlideshow();
});

els.chips.addEventListener("click", (event) => {
  const btn = event.target.closest("[data-cat]");
  if (!btn) return;
  state.category = btn.dataset.cat;
  render();
});

const hotelSortEl = document.getElementById("hotelSort");
if (hotelSortEl) hotelSortEl.addEventListener("click", (event) => {
  const btn = event.target.closest("[data-sort]");
  if (!btn) return;
  state.hotelSort = btn.dataset.sort;
  hotelSortEl.querySelectorAll(".chip").forEach((c) =>
    c.classList.toggle("active", c === btn));
  render();
});

[["hotelMaxPrice", "hotelMaxPrice"], ["hotelMinRating", "hotelMinRating"],
 ["hotelAmenity", "hotelAmenity"]].forEach(([id, key]) => {
  const el = document.getElementById(id);
  if (el) el.addEventListener("change", () => { state[key] = el.value; render(); });
});
const hotelFiltersReset = document.getElementById("hotelFiltersReset");
if (hotelFiltersReset) hotelFiltersReset.addEventListener("click", () => {
  state.hotelMaxPrice = ""; state.hotelMinRating = ""; state.hotelAmenity = "";
  ["hotelMaxPrice", "hotelMinRating", "hotelAmenity"].forEach((id) => {
    const el = document.getElementById(id); if (el) el.value = "";
  });
  render();
});

els.search.addEventListener("input", () => {
  state.query = els.search.value.trim();
  render();
});

document.addEventListener("click", (event) => {
  if (event.target.closest("[data-map-link]")) return;
  const favBtn = event.target.closest("[data-fav]");
  if (favBtn) {
    event.stopPropagation();
    toggleFavorite(favBtn.dataset.fav);
    return;
  }
  const card = event.target.closest(".card[data-id]");
  if (card) {
    const place = state.places.find((p) => p.id === card.dataset.id);
    if (place) openDetails(place);
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  const card = event.target.closest && event.target.closest(".card[data-id]");
  if (card) {
    event.preventDefault();
    const place = state.places.find((p) => p.id === card.dataset.id);
    if (place) openDetails(place);
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && detailOpen) closeDetails();
});

/* Hero slideshow: rotate beautiful landmark photos with a slow
   crossfade and the place name, so the home page feels alive. */
function startHeroSlideshow() {
  const wrap = document.querySelector(".hero-photo");
  if (!wrap) return;
  /* Hero follows the selected governorate: Ibb shows Ibb, Taiz shows
     Taiz, and so on; all-Yemen mixes the featured landmarks. */
  const inCity = (p) => state.city === ALL_CITIES || (p.city || "").trim() === state.city;
  const picks = state.places
    .filter((p) => p.type === "place" && p.image && /^https:/.test(p.image) && inCity(p))
    .sort((a, b) => Number(b.featured) - Number(a.featured))
    .slice(0, 14);
  if (picks.length < 2) return;
  let caption = document.querySelector(".hero-caption");
  if (!caption) {
    caption = document.createElement("div");
    caption.className = "hero-caption";
    document.querySelector(".hero").appendChild(caption);
  }
  let idx = 0;
  const show = () => {
    const place = picks[idx % picks.length];
    const img = document.createElement("img");
    img.alt = "";
    img.decoding = "async";
    img.src = imageAtWidth(place.image, 1400);
    img.className = "hero-slide";
    img.onload = () => {
      wrap.appendChild(img);
      requestAnimationFrame(() => img.classList.add("visible"));
      caption.textContent = "📍 " + place.name + " — " + place.city;
      const old = wrap.querySelectorAll("img:not(.hero-slide), .hero-slide:not(:last-child)");
      setTimeout(() => old.forEach((o) => o.remove()), 1600);
    };
    idx += 1;
  };
  show();
  if (window.__heroTimer) clearInterval(window.__heroTimer);
  window.__heroTimer = setInterval(() => { if (!document.hidden) show(); }, 5000);
}

/* Account page behind the name/avatar: edit display name, favorites,
   and my bookings with their confirmation status. */
function openProfile() {
  let panel = document.getElementById("profilePanel");
  if (!panel) {
    panel = document.createElement("section");
    panel.id = "profilePanel";
    panel.className = "detail-page";
    document.body.appendChild(panel);
  }
  const favs = state.places.filter((p) => isFavorite(p.id));
  let bookings = [];
  try { bookings = JSON.parse(localStorage.getItem("yt-bookings") || "[]"); } catch (e) {}
  panel.innerHTML =
    '<div class="detail-body wrap">' +
    '<button type="button" class="btn ghost small" id="profileBack">→ رجوع</button>' +
    "<h2>حسابي</h2>" +
    '<form class="booking-form" id="profileNameForm"><h4>إعدادات الحساب</h4>' +
    '<label>اسمك المعروض<input id="profileName" value="' +
    escapeHtml(localStorage.getItem("yt-display-name") || "") + '" placeholder="اكتب اسمك"></label>' +
    '<button type="submit" class="btn gold">حفظ الاسم</button></form>' +
    "<h3>♥ المفضلة (" + favs.length + ")</h3>" +
    (favs.length ? favs.map((p) =>
      '<div class="room-card"><div class="room-info"><strong>' + escapeHtml(p.name) +
      "</strong><span>📍 " + escapeHtml(p.city) + "</span></div></div>").join("")
      : "<p>لا توجد أماكن في المفضلة بعد. اضغط القلب على أي معلم أو فندق.</p>") +
    "<h3>🏨 حجوزاتي (" + bookings.length + ")</h3>" +
    (bookings.length ? bookings.map((b) =>
      '<div class="room-card"><div class="room-info"><strong>' + escapeHtml(b.hotel) +
      " — " + escapeHtml(b.room) + "</strong><span>📅 " + escapeHtml(b.date) +
      " · " + escapeHtml(b.nights) + " ليلة · " + escapeHtml(b.guests) + " ضيوف</span>" +
      '<span class="room-price">' + escapeHtml(b.status) + "</span></div></div>").join("")
      : "<p>لا توجد حجوزات بعد. احجز غرفة من صفحة أي فندق وستظهر هنا.</p>") +
    "</div>";
  panel.classList.remove("hidden");
  document.getElementById("profileBack").addEventListener("click", () =>
    panel.classList.add("hidden"));
  document.getElementById("profileNameForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const name = document.getElementById("profileName").value.trim();
    if (name) localStorage.setItem("yt-display-name", name);
    const label = document.getElementById("userName");
    if (label && name) label.textContent = "🌿 مرحباً بك يا " + name + " في سياحة اليمن";
    showToast("حُفظ اسمك ✅");
  });
}

(async function init() {
  let seedVersion = 0;
  try {
    const loaded = await loadPlaces();
    state.places = loaded.places;
    seedVersion = loaded.seedVersion || 0;
  } catch (err) {
    els.placesGrid.innerHTML = "";
    els.placesEmpty.textContent =
      "تعذر تحميل البيانات. إذا فتحت الملف مباشرة من جهازك، شغّل خادماً محلياً بسيطاً كما هو موضح في ملف README.";
    els.placesEmpty.classList.remove("hidden");
    els.hotelsSection.classList.add("hidden");
    renderTabs();
    renderCityChips();
    renderChips();
    return;
  }
  render();
  startHeroSlideshow();
  /* Live update: opening never waits on the network. In the background,
     check the CDN mirror for newer published content; when found, swap
     it in (local additions preserved) and tell the visitor. */
  if (typeof refreshPlacesFromMirror === "function") {
    refreshPlacesFromMirror(state.places, seedVersion).then((fresh) => {
      if (!fresh) return;
      state.places = fresh.places;
      seedVersion = fresh.seedVersion;
      render();
      showToast("وصل تحديث جديد للمحتوى ✅");
    }).catch(() => {});
  }
  const accountLabel = document.getElementById("userName");
  if (accountLabel) {
    accountLabel.style.cursor = "pointer";
    accountLabel.title = "حسابي: الإعدادات والمفضلة والحجوزات";
    accountLabel.addEventListener("click", openProfile);
  }
  if (window.YemenVisitor) {
    window.YemenVisitor.init({
      seedVersion,
      placesCount: state.places.filter((p) => p.type === "place").length,
      hotelsCount: state.places.filter((p) => p.type === "hotel").length,
      onLocationChange: render
    });
  }
})();
