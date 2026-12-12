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

function filteredPlaces() {
  const results = state.places.filter((p) => {
    if (p.type !== sectionType()) return false;
    if (!matchesQuery(p)) return false;
    if (state.city !== ALL_CITIES && (p.city || "").trim() !== state.city) return false;
    if (state.category === "الكل") return true;
    if (state.category === "المفضلة") return isFavorite(p.id);
    return p.category === state.category;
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
  if (!price && !booking) return "";
  return '<div class="' + cssClass + '">' +
    (price ? '<span>💰 ' + escapeHtml(price) + "</span>" : "") +
    (booking ? '<span>🗓️ ' + escapeHtml(booking) + "</span>" : "") +
    "</div>";
}

function cardHtml(place) {
  const fav = isFavorite(place.id);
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
      "المعالم السياحية";
    els.placesGrid.innerHTML = results.map(cardHtml).join("");
    els.placesCount.textContent = results.length ? results.length + " معلم" : "";
    els.placesEmpty.textContent = state.category === "المفضلة" && !state.query
      ? "لا توجد معالم في المفضلة بعد. اضغط القلب على أي معلم لإضافته."
      : "لا توجد معالم مطابقة. جرّب كلمة بحث أخرى أو غيّر المدينة أو التصنيف.";
    els.placesEmpty.classList.toggle("hidden", results.length > 0);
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

/* Thumbnail strip under the large details photo. Only rendered when a
   place has more than one photo; thumbs are small and lazy so opening
   the dialog stays fast. */
function galleryHtml(place, selectedIndex) {
  const images = placeImages(place);
  if (images.length < 2) return "";
  return '<div class="gallery-thumbs" role="group" aria-label="صور ' +
    escapeHtml(place.name) + '">' +
    images.map((src, i) =>
      '<button type="button" class="gallery-thumb' + (i === selectedIndex ? " active" : "") +
        '" data-gallery-index="' + i + '" aria-pressed="' + (i === selectedIndex) +
        '" aria-label="صورة ' + (i + 1) + " من " + images.length + '">' +
        '<img src="' + escapeHtml(imageAtWidth(src, 320)) + '" alt="" width="76" height="58" ' +
          'loading="lazy" decoding="async" fetchpriority="low" onerror="this.remove()">' +
      "</button>"
    ).join("") +
  "</div>";
}

function openDetails(place, selectedIndex) {
  const images = placeImages(place);
  const index = Math.min(Math.max(selectedIndex || 0, 0), Math.max(images.length - 1, 0));
  const fav = isFavorite(place.id);
  const contactBtn = place.contact
    ? '<a class="btn gold" href="tel:' + escapeHtml(place.contact.replace(/\s+/g, "")) +
      '">📞 ' + escapeHtml(place.contact) + "</a>"
    : "";
  /* imageSource may be a source-page URL or a plain credit line such as
     «صور أرسلها صاحب التطبيق»; render each appropriately. */
  const source = place.imageSource
    ? (/^https?:\/\//i.test(place.imageSource)
      ? '<p class="image-source">مصدر الصورة: <a href="' + escapeHtml(place.imageSource) +
        '" target="_blank" rel="noopener">' +
        (place.imageSource.includes("commons.wikimedia.org") ? "Wikimedia Commons" : "رابط المصدر") +
        "</a></p>"
      : '<p class="image-source">مصدر الصور: ' + escapeHtml(place.imageSource) + "</p>")
    : "";

  els.dialog.innerHTML =
    '<div style="position:relative">' +
      mediaHtml(place, "details-media", 900, images[index], "detailsMainImage") +
      '<button class="close-btn" id="closeDialog" aria-label="إغلاق">✕</button>' +
    "</div>" +
    galleryHtml(place, index) +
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
    openDetails(place, index);
  });
  els.dialog.querySelectorAll("[data-gallery-index]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = Number(btn.dataset.galleryIndex);
      const main = document.getElementById("detailsMainImage");
      if (!main || !images[next]) return;
      main.src = imageAtWidth(images[next], 900);
      els.dialog.querySelectorAll("[data-gallery-index]").forEach((thumb) => {
        const active = Number(thumb.dataset.galleryIndex) === next;
        thumb.classList.toggle("active", active);
        thumb.setAttribute("aria-pressed", String(active));
      });
    });
  });

  if (typeof els.dialog.showModal === "function") {
    if (!els.dialog.open) els.dialog.showModal();
  } else {
    els.dialog.setAttribute("open", "");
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
    renderTabs();
    renderCityChips();
    renderChips();
    return;
  }
  render();
})();
