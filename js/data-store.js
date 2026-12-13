/* Yemen Tourism App — shared data layer.
   Data lives in data/places.json (published seed) and can be overridden
   locally from the admin panel, which saves to localStorage on this
   device only. The seed file carries a numeric "dataVersion": bump it
   whenever the published data changes. On load, a newer seed is merged
   over older local data (see mergeSeedPlaces) so published fixes reach
   devices that saved local data earlier, instead of stale localStorage
   shadowing the seed forever. */

const PLACES_KEY = "yemenTourism.places.v1";
const FAVORITES_KEY = "yemenTourism.favorites.v1";
const GOVERNORATES_KEY = "yemenTourism.governorates.v1";

/* Live-update mirror: jsDelivr serves the published repo through a CDN
   that stays reachable where github.io is blocked (e.g. Yemen). The
   installed Android app opens instantly from its bundled assets, then
   checks this mirror in the background; a newer dataVersion is merged
   over local data (local additions and uploaded photos preserved) and
   saved, so the next open starts from the newest content offline.
   jsDelivr caches branch files at the edge (s-maxage 12h); after each
   publish we purge via https://purge.jsdelivr.net/gh/<repo>@main/<path>
   so updates reach devices promptly instead of waiting out the cache. */
const MIRROR_BASE =
  "https://cdn.jsdelivr.net/gh/osama-t-alosaimi/yemen-tourism-app@main/";

async function fetchMirrorJson(path) {
  const res = await fetch(MIRROR_BASE + path, { cache: "no-store" });
  if (!res.ok) throw new Error("mirror " + path + " HTTP " + res.status);
  return res.json();
}

const CATEGORIES = ["الكل", "معالم أثرية", "مدن تاريخية", "طبيعة", "سواحل وشواطئ", "منتزهات وحدائق", "فنادق", "المفضلة"];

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
    googleRating: String(p.googleRating || "").trim(),
    starRating: Math.min(5, Math.max(0, Number(p.starRating) || 0)),
    amenities: (Array.isArray(p.amenities) ? p.amenities : String(p.amenities || "").split(/[,\n]/))
      .map((a) => String(a || "").trim()).filter(Boolean),
    nearestLandmark: p.nearestLandmark && typeof p.nearestLandmark === "object"
      ? { id: String(p.nearestLandmark.id || "").trim(),
          name: String(p.nearestLandmark.name || "").trim(),
          distanceKm: Number(p.nearestLandmark.distanceKm) || null }
      : { id: "", name: String(p.nearestLandmark || "").trim(), distanceKm: null },
    rooms: (Array.isArray(p.rooms) ? p.rooms : [])
      .map((r) => ({
        name: String((r && r.name) || "").trim(),
        price: Number(r && r.price) || null,
        currency: String((r && r.currency) || "").trim(),
        capacity: String((r && r.capacity) || "").trim(),
        available: !r || r.available !== false
      }))
      .filter((r) => r.name),
    /* Rich landmark content (history sections); hotels leave these empty. */
    founded: String(p.founded || "").trim(),
    history: String(p.history || "").trim(),
    architecture: String(p.architecture || "").trim(),
    significance: String(p.significance || "").trim(),
    facts: (Array.isArray(p.facts) ? p.facts : String(p.facts || "").split(/\r?\n/))
      .map((f) => String(f || "").trim()).filter(Boolean),
    sources: (Array.isArray(p.sources) ? p.sources : [])
      .map((src) => ({
        title: String((src && src.title) || "").trim(),
        url: String((src && src.url) || "").trim()
      }))
      .filter((src) => /^https?:\/\//i.test(src.url)),
    imageCredits: (Array.isArray(p.imageCredits) ? p.imageCredits : [])
      .map((c) => ({
        url: String((c && c.url) || "").trim(),
        title: String((c && c.title) || "").trim(),
        author: String((c && c.author) || "").trim(),
        license: String((c && c.license) || "").trim(),
        pageUrl: String((c && c.pageUrl) || "").trim()
      })),
    /* Public social posts about the landmark: links to the original post
       only, never copies of the (copyrighted) photos. */
    socialLinks: (Array.isArray(p.socialLinks) ? p.socialLinks : [])
      .map((s) => ({
        platform: String((s && s.platform) || "").trim(),
        url: String((s && s.url) || "").trim(),
        author: String((s && s.author) || "").trim(),
        title: String((s && s.title) || "").trim()
      }))
      .filter((s) => /^https:\/\//i.test(s.url)),
    /* Legitimate video embeds/links only (YouTube embed or platform
       link); videos are never downloaded or copied into the app. */
    videos: (Array.isArray(p.videos) ? p.videos : [])
      .map((v) => ({
        title: String((v && v.title) || "").trim(),
        url: String((v && v.url) || "").trim(),
        source: String((v && v.source) || "").trim()
      }))
      .filter((v) => /^https:\/\//i.test(v.url)),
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

function dataVersionOf(data) {
  const v = data && typeof data === "object" ? Number(data.dataVersion) : NaN;
  return Number.isFinite(v) && v > 0 ? v : 0;
}

/* Local record: { version, seedVersion, places }. Records saved before
   seed versioning have no seedVersion and count as version 0, so the
   first versioned seed always merges over them. */
function readLocalData() {
  try {
    const raw = localStorage.getItem(PLACES_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const places = extractPlaces(parsed);
    if (!places) return null;
    return { places, seedVersion: dataVersionOf({ dataVersion: parsed.seedVersion }) };
  } catch (err) {
    return null;
  }
}

function readLocalPlaces() {
  const local = readLocalData();
  return local ? local.places : null;
}

/* Saving admin edits keeps the seed version the local data is based on,
   unless the caller passes a newer one (seed merge / import). */
function saveLocalPlaces(places, seedVersion) {
  let version = Number(seedVersion);
  if (!Number.isFinite(version) || version < 0) {
    const existing = readLocalData();
    version = existing ? existing.seedVersion : 0;
  }
  localStorage.setItem(
    PLACES_KEY,
    JSON.stringify({ version: 1, seedVersion: version, places })
  );
}

/* Merge a newer published seed over older local data.
   - Seed items win by id, so published corrections (e.g. new photos)
     replace stale local copies.
   - Photos the owner uploaded from their device (data URLs) on a seed
     item are kept, appended after the seed gallery; if the seed item
     has no photo at all, an uploaded one becomes its main image.
   - Local-only items (ids absent from the seed, e.g. hotels the owner
     added in the admin panel) are preserved untouched, in order.
   Trade-off: other local edits to seed items, and local deletions of
   seed items, are replaced/restored when the seed version increases. */
function mergeSeedPlaces(seedPlaces, localPlaces) {
  const localById = new Map();
  (Array.isArray(localPlaces) ? localPlaces : []).forEach((p) => {
    if (p && p.id && !localById.has(p.id)) localById.set(p.id, p);
  });
  const seedIds = new Set();
  const merged = (Array.isArray(seedPlaces) ? seedPlaces : []).map((seed) => {
    seedIds.add(seed.id);
    const local = localById.get(seed.id);
    if (!local) return seed;
    const uploaded = placeImages(local).filter(
      (src) => src.startsWith("data:") && !placeImages(seed).includes(src)
    );
    if (!uploaded.length) return seed;
    const images = placeImages(seed).concat(uploaded);
    return Object.assign({}, seed, { image: images[0] || "", images });
  });
  (Array.isArray(localPlaces) ? localPlaces : []).forEach((p) => {
    if (p && p.id && !seedIds.has(p.id)) merged.push(p);
  });
  return merged;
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

async function fetchSeedData() {
  /* Default HTTP caching; the service worker revalidates data network-first
     when online, so this stays fresh without blocking on the network. */
  const res = await fetch("data/places.json");
  if (!res.ok) throw new Error("places.json HTTP " + res.status);
  const data = await res.json();
  const places = extractPlaces(data);
  if (!places) throw new Error("places.json: unexpected format");
  return { places, dataVersion: dataVersionOf(data) };
}

async function fetchSeedPlaces() {
  const seed = await fetchSeedData();
  return seed.places;
}

/* Returns { places, source: "local" | "seed" | "merged", seedVersion }.
   The seed is fetched on every load (network-first via the service
   worker, cached copy offline) so a newer published dataVersion can
   merge over stale local data. When the seed cannot be fetched at all,
   local data is used as-is. */
async function loadPlaces() {
  const local = readLocalData();
  let seed = null;
  try {
    seed = await fetchSeedData();
  } catch (err) {
    if (local && local.places.length) {
      return { places: local.places, source: "local", seedVersion: local.seedVersion };
    }
    throw err;
  }
  if (!local || !local.places.length) {
    return { places: seed.places, source: "seed", seedVersion: seed.dataVersion };
  }
  if (seed.dataVersion <= local.seedVersion) {
    return { places: local.places, source: "local", seedVersion: local.seedVersion };
  }
  const merged = mergeSeedPlaces(seed.places, local.places);
  try {
    saveLocalPlaces(merged, seed.dataVersion);
  } catch (err) {
    /* Storage full: still show the merged data this visit; the merge
       simply runs again next load. */
  }
  return { places: merged, source: "merged", seedVersion: seed.dataVersion };
}

/* Background live update (never blocks opening): fetch the mirror's
   places.json; if its dataVersion is newer than what this device runs,
   merge it over the current places — local-only additions and uploaded
   device photos survive via mergeSeedPlaces — save to localStorage for
   the next open, and return { places, seedVersion }. Returns null when
   offline, unreachable, or already up to date. */
async function refreshPlacesFromMirror(currentPlaces, currentSeedVersion) {
  let data;
  try {
    data = await fetchMirrorJson("data/places.json");
  } catch (err) {
    return null;
  }
  const remotePlaces = extractPlaces(data);
  const remoteVersion = dataVersionOf(data);
  if (!remotePlaces || !remotePlaces.length) return null;
  if (remoteVersion <= (Number(currentSeedVersion) || 0)) return null;
  const merged = mergeSeedPlaces(remotePlaces, currentPlaces || []);
  try {
    saveLocalPlaces(merged, remoteVersion);
  } catch (err) {
    /* Storage full: still hand back the merged data for this session. */
  }
  return { places: merged, seedVersion: remoteVersion };
}

/* Same idea for governorate profiles: the newest fetched copy is kept
   in localStorage and used on the next open; returns the fresh list
   when it changed, otherwise null. */
async function refreshGovernoratesFromMirror() {
  let data;
  try {
    data = await fetchMirrorJson("data/governorates.json");
  } catch (err) {
    return null;
  }
  const list = data && Array.isArray(data.governorates) ? data.governorates : null;
  if (!list || !list.length) return null;
  const serialized = JSON.stringify(list);
  try {
    if (localStorage.getItem(GOVERNORATES_KEY) === serialized) return null;
    localStorage.setItem(GOVERNORATES_KEY, serialized);
  } catch (err) {
    /* Storage full/unavailable: still return the fresh copy. */
  }
  return list;
}

function readCachedGovernorates() {
  try {
    const parsed = JSON.parse(localStorage.getItem(GOVERNORATES_KEY) || "null");
    return Array.isArray(parsed) && parsed.length ? parsed : null;
  } catch (err) {
    return null;
  }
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
