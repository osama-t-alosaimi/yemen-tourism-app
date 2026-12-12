/* Yemen Tourism App — home page */

const ALL_CITIES = "كل المدن";
/* Sanaa and Ibb are the starting focus, so they lead the city filter
   and the default ordering; other cities follow from the data itself. */
const PRIORITY_CITIES = ["صنعاء", "إب"];

const state = {
  places: [],
  category: "الكل",
  city: ALL_CITIES,
  query: "",
  favorites: readFavorites()
};

const els = {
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
  dialog: document.getElementById("detailsDialog")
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
function cityList() {
  const seen = [];
  state.places.forEach((p) => {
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

function filteredPlaces() {
  const results = state.places.filter((p) => {
    if (!matchesQuery(p)) return false;
    if (state.city !== ALL_CITIES && (p.city || "").trim() !== state.city) return false;
    if (state.category === "الكل") return true;
    if (state.category === "المفضلة") return isFavorite(p.id);
    if (state.category === "فنادق") return p.type === "hotel";
    return p.type === "place" && p.category === state.category;
  });
  /* Default order: Sanaa first, then Ibb, then the rest of Yemen;
     featured items lead within each city group, data order otherwise. */
  return results
    .map((p, i) => ({ p, i }))
    .sort((a, b) =>
      cityRank(a.p.city) - cityRank(b.p.city) ||
      Number(b.p.featured) - Number(a.p.featured) ||
      a.i - b.i
    )
    .map((entry) => entry.p);
}

function mediaHtml(place, cssClass, width) {
  const letter = escapeHtml((place.name || "ي").trim().charAt(0) || "ي");
  /* Cards load a 480px-wide thumb (~1.5 MiB for all 21 images instead of
     ~4.4 MiB at 900px); the details dialog keeps the full stored image. */
  const img = place.image
    ? '<img src="' + escapeHtml(imageAtWidth(place.image, width || 480)) +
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
  if (!price && !booking) return "";
  return '<div class="' + cssClass + '">' +
    (price ? '<span>💰 ' + escapeHtml(price) + "</span>" : "") +
    (booking ? '<span>🗓️ ' + escapeHtml(booking) + "</span>" : "") +
    "</div>";
}

function cardHtml(place) {
  const fav = isFavorite(place.id);
  const badge = place.type === "hotel" ? "فندق" : place.category;
  return (
    '<article class="card" data-id="' + escapeHtml(place.id) + '" tabindex="0" role="button" aria-label="' +
      escapeHtml(place.name) + '">' +
      '<div style="position:relative">' +
        mediaHtml(place, "card-media") +
        '<span class="badge">' + escapeHtml(badge) + "</span>" +
        '<button class="fav-btn' + (fav ? " is-fav" : "") + '" data-fav="' + escapeHtml(place.id) +
          '" aria-label="المفضلة" title="المفضلة">' + (fav ? "♥" : "♡") + "</button>" +
      "</div>" +
      '<div class="card-body">' +
        "<h3>" + escapeHtml(place.name) + "</h3>" +
        '<span class="card-city">📍 ' + escapeHtml(place.city) + "</span>" +
        '<p class="card-desc">' + escapeHtml(place.shortDescription) + "</p>" +
        hotelFactsHtml(place, "hotel-facts") +
        '<div class="card-actions">' +
          '<a class="map-link" data-map-link href="' + escapeHtml(mapLink(place)) +
            '" target="_blank" rel="noopener">🗺️ الموقع على الخريطة</a>' +
        "</div>" +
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

function renderChips() {
  els.chips.innerHTML = CATEGORIES.map((cat) =>
    '<button class="chip' + (cat === state.category ? " active" : "") +
    '" data-cat="' + escapeHtml(cat) + '">' + escapeHtml(cat) + "</button>"
  ).join("");
}

function render() {
  renderCityChips();
  renderChips();
  const results = filteredPlaces();
  const places = results.filter((p) => p.type === "place");
  const hotels = results.filter((p) => p.type === "hotel");

  const showPlaces = state.category !== "فنادق";
  const showHotels = state.category === "الكل" || state.category === "فنادق" ||
    state.category === "المفضلة" || Boolean(state.query);

  els.placesSection.classList.toggle("hidden", !showPlaces);
  els.hotelsSection.classList.toggle("hidden", !showHotels);

  els.placesTitle.textContent =
    state.category === "المفضلة" ? "المفضلة" :
    state.category !== "الكل" ? state.category :
    state.city !== ALL_CITIES ? "معالم " + state.city :
    "المعالم والأماكن السياحية";

  els.placesGrid.innerHTML = places.map(cardHtml).join("");
  els.placesCount.textContent = places.length ? places.length + " مكان" : "";
  els.placesEmpty.textContent =
    "لا توجد نتائج مطابقة. جرّب كلمة بحث أخرى أو غيّر المدينة أو التصنيف.";
  els.placesEmpty.classList.toggle("hidden", places.length > 0 || !showPlaces);

  els.hotelsGrid.innerHTML = hotels.map(cardHtml).join("");
  els.hotelsCount.textContent = hotels.length ? hotels.length + " فندق" : "";
  const anyHotels = state.places.some((p) => p.type === "hotel");
  els.hotelsEmpty.textContent = anyHotels
    ? "لا توجد فنادق مطابقة لبحثك أو للمدينة المختارة حالياً."
    : "لا توجد فنادق مضافة بعد. تُضاف الفنادق وصورها وأسعارها ومواعيد الحجز من لوحة المسؤول.";
  els.hotelsEmpty.classList.toggle("hidden", hotels.length > 0 || !showHotels);
}

function openDetails(place) {
  const fav = isFavorite(place.id);
  const contactBtn = place.contact
    ? '<a class="btn gold" href="tel:' + escapeHtml(place.contact.replace(/\s+/g, "")) +
      '">📞 ' + escapeHtml(place.contact) + "</a>"
    : "";
  const source = place.imageSource
    ? '<p class="image-source">مصدر الصورة: <a href="' + escapeHtml(place.imageSource) +
      '" target="_blank" rel="noopener">' +
      (place.imageSource.includes("commons.wikimedia.org") ? "Wikimedia Commons" : "رابط المصدر") +
      "</a></p>"
    : "";

  els.dialog.innerHTML =
    '<div style="position:relative">' +
      mediaHtml(place, "details-media", 900) +
      '<button class="close-btn" id="closeDialog" aria-label="إغلاق">✕</button>' +
    "</div>" +
    '<div class="details-body">' +
      "<h2>" + escapeHtml(place.name) + "</h2>" +
      '<div class="details-meta">' +
        '<span class="meta-pill">📍 ' + escapeHtml(place.city) + "</span>" +
        '<span class="meta-pill">' + escapeHtml(place.type === "hotel" ? "فندق" : place.category) + "</span>" +
      "</div>" +
      '<p class="details-desc">' + escapeHtml(place.description) + "</p>" +
      hotelFactsHtml(place, "hotel-facts details-facts") +
      '<div class="details-actions">' +
        '<a class="btn" href="' + escapeHtml(mapLink(place)) + '" target="_blank" rel="noopener">🗺️ الموقع على الخريطة</a>' +
        contactBtn +
        '<button class="btn ghost" id="dialogFav">' + (fav ? "♥ في المفضلة" : "♡ أضف للمفضلة") + "</button>" +
      "</div>" +
      source +
    "</div>";

  document.getElementById("closeDialog").addEventListener("click", () => els.dialog.close());
  document.getElementById("dialogFav").addEventListener("click", () => {
    toggleFavorite(place.id);
    openDetails(place);
  });

  if (typeof els.dialog.showModal === "function") {
    if (!els.dialog.open) els.dialog.showModal();
  } else {
    els.dialog.setAttribute("open", "");
  }
}

els.cityChips.addEventListener("click", (event) => {
  const btn = event.target.closest("[data-city]");
  if (!btn) return;
  state.city = btn.dataset.city;
  render();
});

els.chips.addEventListener("click", (event) => {
  const btn = event.target.closest("[data-cat]");
  if (!btn) return;
  state.category = btn.dataset.cat;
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

els.dialog.addEventListener("click", (event) => {
  if (event.target === els.dialog) els.dialog.close();
});

(async function init() {
  try {
    const { places } = await loadPlaces();
    state.places = places;
  } catch (err) {
    els.placesGrid.innerHTML = "";
    els.placesEmpty.textContent =
      "تعذر تحميل البيانات. إذا فتحت الملف مباشرة من جهازك، شغّل خادماً محلياً بسيطاً كما هو موضح في ملف README.";
    els.placesEmpty.classList.remove("hidden");
    els.hotelsSection.classList.add("hidden");
    renderCityChips();
    renderChips();
    return;
  }
  render();
})();
