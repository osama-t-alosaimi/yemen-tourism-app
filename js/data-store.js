/* Yemen Tourism App — shared data layer.
   Data lives in data/places.json (published) and can be overridden locally
   from the admin panel, which saves to localStorage on this device only. */

const PLACES_KEY = "yemenTourism.places.v1";
const FAVORITES_KEY = "yemenTourism.favorites.v1";

const CATEGORIES = ["الكل", "معالم أثرية", "طبيعة", "مدن تاريخية", "فنادق", "المفضلة"];

function normalizePlace(raw, index) {
  const p = raw && typeof raw === "object" ? raw : {};
  const type = p.type === "hotel" ? "hotel" : "place";
  const lat = Number(p.lat);
  const lng = Number(p.lng);
  const rawPrice = p.pricePerNight !== undefined ? p.pricePerNight : p.price;
  const price = Number(rawPrice);
  const rawBookingDate = String(p.bookingStartDate || p.bookingStart || "").trim();
  /* Gallery images: accept an array (published data) or one URL per line
     (admin form / older exports), trim, and de-duplicate while keeping
     order. The main image leads the gallery. */
  /* Split text galleries by line. Do not split on commas: uploaded
     photos are data URLs and contain a comma after the MIME header. */
  const rawImages = Array.isArray(p.images)
    ? p.images
    : String(p.images || "").split(/\r?\n/).flatMap((line) => {
        const clean = line.trim();
        return clean && !clean.startsWith("data:")
          ? clean.split(",").map((part) => part.trim())
          : [clean];
      });
  const gallery = [];
  rawImages.forEach((src) => {
    const clean = String(src || "").trim();
    if (clean && !gallery.includes(clean)) gallery.push(clean);
  });
  const mainImage = String(p.image || "").trim() || gallery[0] || "";
  const images = mainImage
    ? [mainImage].concat(gallery.filter((src) => src !== mainImage))
    : gallery;
  return {
    id: String(p.id || "place-" + Date.now() + "-" + (index || 0)),
    type,
    category: String(p.category || (type === "hotel" ? "فنادق" : "معالم أثرية")),
    name: String(p.name || "").trim(),
    city: String(p.city || "").trim(),
    shortDescription: String(p.shortDescription || "").trim(),
    description: String(p.description || p.shortDescription || "").trim(),
    image: mainImage,
    images,
    imageSource: String(p.imageSource || "").trim(),
    mapUrl: String(p.mapUrl || "").trim(),
    lat: Number.isFinite(lat) && p.lat !== null && p.lat !== "" ? lat : null,
    lng: Number.isFinite(lng) && p.lng !== null && p.lng !== "" ? lng : null,
    contact: String(p.contact || "").trim(),
    /* Hotel-only optional fields. Older imported data without them
       normalizes to empty values instead of breaking. */
    pricePerNight: Number.isFinite(price) && price >= 0 &&
      rawPrice !== null && rawPrice !== "" && rawPrice !== undefined ? price : null,
    currency: String(p.currency || "").trim(),
    bookingStartDate: /^\d{4}-\d{2}-\d{2}$/.test(rawBookingDate) ? rawBookingDate : "",
    bookingStatus: String(p.bookingStatus || "").trim(),
    featured: Boolean(p.featured)
  };
}

/* Combine the admin form's three photo sources without losing any:
   an explicit main-image URL wins; otherwise the first uploaded photo is
   main. Uploaded photos keep their chosen order, then extra URL photos. */
function mergeFormImages(mainUrl, uploadedImages, extraUrls) {
  const main = String(mainUrl || "").trim();
  const uploaded = [];
  (Array.isArray(uploadedImages) ? uploadedImages : []).forEach((src) => {
    const clean = String(src || "").trim();
    if (clean && !uploaded.includes(clean)) uploaded.push(clean);
  });
  const extras = [];
  (Array.isArray(extraUrls) ? extraUrls : String(extraUrls || "").split(/\r?\n/))
    .forEach((src) => {
      const clean = String(src || "").trim();
      if (clean && !extras.includes(clean)) extras.push(clean);
    });
  const image = main || uploaded[0] || extras[0] || "";
  const images = [];
  [image].concat(uploaded, extras).forEach((src) => {
    if (src && !images.includes(src)) images.push(src);
  });
  return { image, images };
}

/* Dimensions after fitting an uploaded photo inside maxDimension while
   preserving aspect ratio; never upscale a smaller original. */
function fitImageDimensions(width, height, maxDimension) {
  const w = Number(width) || 0;
  const h = Number(height) || 0;
  const max = Number(maxDimension) || 1200;
  if (!w || !h) return { width: 0, height: 0 };
  const scale = Math.min(1, max / Math.max(w, h));
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale))
  };
}

/* Approximate decoded byte size of a base64 data URL (for storage
   warnings); plain URLs and relative paths count as negligible. */
function dataUrlByteSize(src) {
  const value = String(src || "");
  if (!value.startsWith("data:")) return 0;
  const comma = value.indexOf(",");
  if (comma === -1) return value.length;
  const payload = value.slice(comma + 1);
  if (/;base64/i.test(value.slice(0, comma))) {
    const padding = payload.endsWith("==") ? 2 : payload.endsWith("=") ? 1 : 0;
    return Math.max(0, Math.floor(payload.length * 3 / 4) - padding);
  }
  try { return decodeURIComponent(payload).length; } catch (err) { return payload.length; }
}

function placesStorageBytes(places) {
  const json = JSON.stringify({ version: 1, places });
  /* localStorage quotas are commonly counted in UTF-16 code units. */
  return json.length * 2;
}

function normalizePlaces(list) {
  if (!Array.isArray(list)) return [];
  return list.map(normalizePlace).filter((p) => p.name);
}

function extractPlaces(data) {
  if (Array.isArray(data)) return normalizePlaces(data);
  if (data && Array.isArray(data.places)) return normalizePlaces(data.places);
  return null;
}

function readLocalPlaces() {
  try {
    const raw = localStorage.getItem(PLACES_KEY);
    if (!raw) return null;
    return extractPlaces(JSON.parse(raw));
  } catch (err) {
    return null;
  }
}

function saveLocalPlaces(places) {
  localStorage.setItem(PLACES_KEY, JSON.stringify({ version: 1, places }));
}

function clearLocalPlaces() {
  localStorage.removeItem(PLACES_KEY);
}

/* All photos for a place, main image first, de-duplicated. Works for
   places with a gallery (images) and older data with a single image. */
function placeImages(place) {
  if (!place) return [];
  const list = [];
  [place.image].concat(Array.isArray(place.images) ? place.images : [])
    .forEach((src) => {
      const clean = String(src || "").trim();
      if (clean && !list.includes(clean)) list.push(clean);
    });
  return list;
}

/* Return a smaller Wikimedia thumbnail for list/card display without
   changing the stored image URL. Wikimedia rounds widths up to standard
   buckets, so width=160 serves a ~250px thumb and width=480 a ~500px one.
   Non-Wikimedia URLs are returned unchanged. */
function imageAtWidth(url, width) {
  const src = String(url || "").trim();
  if (!src || !width) return src;
  /* Local Hisn Hub photos ship with 320px thumbnails next to the full
     images, so list/gallery thumbs stay light. */
  if (width <= 320) {
    const local = src.match(/^images\/hisn-hub\/(hisn-hub-\d+\.jpg)$/);
    if (local) return "images/hisn-hub/thumbs/" + local[1];
  }
  if (/commons\.wikimedia\.org\/wiki\/Special:FilePath\//i.test(src)) {
    if (/[?&]width=\d+/i.test(src)) {
      return src.replace(/([?&]width=)\d+/i, "$1" + width);
    }
    return src + (src.includes("?") ? "&" : "?") + "width=" + width;
  }
  if (/upload\.wikimedia\.org\/.*\/thumb\/.*\/\d+px-/i.test(src)) {
    return src.replace(/\/\d+px-([^/]+)$/i, "/" + width + "px-$1");
  }
  return src;
}

async function fetchSeedPlaces() {
  /* Default HTTP caching; the service worker revalidates data network-first
     when online, so this stays fresh without blocking on the network. */
  const res = await fetch("data/places.json");
  if (!res.ok) throw new Error("places.json HTTP " + res.status);
  const data = await res.json();
  const places = extractPlaces(data);
  if (!places) throw new Error("places.json: unexpected format");
  return places;
}

/* Returns { places, source: "local" | "seed" } */
async function loadPlaces() {
  const local = readLocalPlaces();
  if (local && local.length) return { places: local, source: "local" };
  const seed = await fetchSeedPlaces();
  return { places: seed, source: "seed" };
}

function readFavorites() {
  try {
    const raw = JSON.parse(localStorage.getItem(FAVORITES_KEY) || "[]");
    return Array.isArray(raw) ? raw.map(String) : [];
  } catch (err) {
    return [];
  }
}

function saveFavorites(ids) {
  localStorage.setItem(FAVORITES_KEY, JSON.stringify(ids));
}

function mapLink(place) {
  if (place.mapUrl) return place.mapUrl;
  /* With verified coordinates, link straight to directions to the place
     itself instead of a generic name search. */
  if (place.lat !== null && place.lng !== null) {
    return "https://www.google.com/maps/dir/?api=1&destination=" +
      encodeURIComponent(place.lat + "," + place.lng);
  }
  const query = [place.name, place.city, "اليمن"].filter(Boolean).join(" ");
  return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(query);
}

function hotelPriceLabel(place) {
  if (!place || place.type !== "hotel" || place.pricePerNight === null) return "";
  const amount = Number(place.pricePerNight).toLocaleString("ar-YE-u-nu-latn");
  return "سعر الليلة: " + amount + (place.currency ? " " + place.currency : "");
}

function hotelBookingLabel(place) {
  if (!place || place.type !== "hotel") return "";
  const parts = [];
  if (place.bookingStatus) parts.push(place.bookingStatus);
  if (place.bookingStartDate) parts.push("بداية الحجز: " + place.bookingStartDate);
  return parts.join(" · ");
}

function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

let toastTimer = null;
function showToast(message) {
  let toast = document.querySelector(".toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.className = "toast";
    toast.setAttribute("role", "status");
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 3200);
}
