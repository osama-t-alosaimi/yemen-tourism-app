/* Yemen Tourism App — admin panel.
   Edits are saved to localStorage on this device and appear immediately on
   the home page. To publish for everyone, export the JSON and commit it to
   GitHub as data/places.json. */

let places = [];
let editingId = null;

const els = {
  sourceHint: document.getElementById("sourceHint"),
  statPlaces: document.getElementById("statPlaces"),
  statHotels: document.getElementById("statHotels"),
  statTotal: document.getElementById("statTotal"),
  form: document.getElementById("placeForm"),
  formTitle: document.getElementById("formTitle"),
  saveBtn: document.getElementById("saveBtn"),
  cancelEditBtn: document.getElementById("cancelEditBtn"),
  list: document.getElementById("adminList"),
  empty: document.getElementById("adminEmpty"),
  search: document.getElementById("adminSearch"),
  exportBtn: document.getElementById("exportBtn"),
  importBtn: document.getElementById("importBtn"),
  importFile: document.getElementById("importFile"),
  resetBtn: document.getElementById("resetBtn"),
  f: {
    id: document.getElementById("fId"),
    name: document.getElementById("fName"),
    type: document.getElementById("fType"),
    category: document.getElementById("fCategory"),
    city: document.getElementById("fCity"),
    short: document.getElementById("fShort"),
    desc: document.getElementById("fDesc"),
    image: document.getElementById("fImage"),
    images: document.getElementById("fImages"),
    imageSource: document.getElementById("fImageSource"),
    mapUrl: document.getElementById("fMapUrl"),
    contact: document.getElementById("fContact"),
    price: document.getElementById("fPrice"),
    currency: document.getElementById("fCurrency"),
    bookingStatus: document.getElementById("fBookingStatus"),
    bookingStartDate: document.getElementById("fBookingStartDate"),
    lat: document.getElementById("fLat"),
    lng: document.getElementById("fLng")
  }
};

function persist(message) {
  saveLocalPlaces(places);
  render();
  if (message) showToast(message);
}

function renderStats() {
  const hotels = places.filter((p) => p.type === "hotel").length;
  els.statPlaces.textContent = places.length - hotels;
  els.statHotels.textContent = hotels;
  els.statTotal.textContent = places.length;
}

function thumbHtml(place) {
  const letter = escapeHtml((place.name || "ي").trim().charAt(0) || "ي");
  /* Small 160px thumbnail for the 58px list thumb: the stored 900px images
     totalled ~4.4 MiB for 21 items and were the main reason the panel felt
     slow to open. The original URL in the data is untouched. */
  const img = place.image
    ? '<img src="' + escapeHtml(imageAtWidth(place.image, 160)) +
      '" alt="" width="58" height="58" loading="lazy" decoding="async" fetchpriority="low" onerror="this.remove()">'
    : "";
  return '<div class="admin-thumb">' + letter + img + "</div>";
}

/* Small lazy thumbnails for places with a photo gallery, so the admin
   can see all photos at a glance without slowing the list down. */
function galleryStripHtml(place) {
  const images = placeImages(place);
  if (images.length < 2) return "";
  return '<div class="admin-gallery" aria-label="صور ' + escapeHtml(place.name) + '">' +
    images.map((src) =>
      '<img src="' + escapeHtml(imageAtWidth(src, 160)) + '" alt="" width="42" height="32" ' +
        'loading="lazy" decoding="async" fetchpriority="low" onerror="this.remove()">'
    ).join("") +
  "</div>";
}

function renderList() {
  const q = els.search.value.trim().toLowerCase();
  const visible = places.filter((p) =>
    !q || [p.name, p.city, p.category].join(" ").toLowerCase().includes(q)
  );
  els.list.innerHTML = visible.map((p) =>
    '<div class="admin-item">' +
      thumbHtml(p) +
      '<div class="info"><b>' + escapeHtml(p.name) + "</b>" +
        '<div class="sub">' + escapeHtml(p.type === "hotel" ? "فندق" : p.category) +
        " · " + escapeHtml(p.city) +
        (hotelPriceLabel(p) ? " · " + escapeHtml(hotelPriceLabel(p)) : "") +
        (hotelBookingLabel(p) ? " · " + escapeHtml(hotelBookingLabel(p)) : "") +
        "</div>" + galleryStripHtml(p) + "</div>" +
      '<div class="row-actions">' +
        '<button class="btn ghost small" type="button" data-edit="' + escapeHtml(p.id) + '">✏️ تعديل</button>' +
        '<button class="btn danger small" type="button" data-delete="' + escapeHtml(p.id) + '">🗑️ حذف</button>' +
      "</div>" +
    "</div>"
  ).join("");
  els.empty.classList.toggle("hidden", visible.length > 0);
}

function render() {
  renderStats();
  renderList();
}

function syncHotelFields() {
  const isHotel = els.f.type.value === "hotel";
  document.querySelectorAll(".hotel-field").forEach((field) => {
    field.classList.toggle("hidden", !isHotel);
  });
}

function resetForm() {
  editingId = null;
  els.form.reset();
  els.f.id.value = "";
  els.f.type.value = "place";
  els.f.category.value = "معالم أثرية";
  syncHotelFields();
  els.formTitle.textContent = "إضافة مكان جديد";
  els.saveBtn.textContent = "💾 حفظ";
  els.cancelEditBtn.classList.add("hidden");
}

function fillForm(place) {
  editingId = place.id;
  els.f.id.value = place.id;
  els.f.name.value = place.name;
  els.f.type.value = place.type;
  els.f.category.value = place.category;
  els.f.city.value = place.city;
  els.f.short.value = place.shortDescription;
  els.f.desc.value = place.description;
  els.f.image.value = place.image;
  /* Extra gallery photos, one per line, excluding the main image which
     has its own field above; saving re-joins them so none are lost. */
  els.f.images.value = placeImages(place)
    .filter((src) => src !== place.image)
    .join("\n");
  els.f.imageSource.value = place.imageSource;
  els.f.mapUrl.value = place.mapUrl;
  els.f.contact.value = place.contact;
  els.f.price.value = place.pricePerNight === null ? "" : place.pricePerNight;
  els.f.currency.value = place.currency || "";
  els.f.bookingStatus.value = place.bookingStatus || "";
  els.f.bookingStartDate.value = place.bookingStartDate || "";
  syncHotelFields();
  els.f.lat.value = place.lat === null ? "" : place.lat;
  els.f.lng.value = place.lng === null ? "" : place.lng;
  els.formTitle.textContent = "تعديل: " + place.name;
  els.saveBtn.textContent = "💾 حفظ التعديل";
  els.cancelEditBtn.classList.remove("hidden");
  els.form.scrollIntoView({ behavior: "smooth", block: "start" });
  els.f.name.focus();
}

function slugify(text) {
  const slug = String(text).trim().toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "place";
}

function uniqueId(base) {
  let id = base;
  let n = 2;
  while (places.some((p) => p.id === id)) {
    id = base + "-" + n;
    n += 1;
  }
  return id;
}

els.f.type.addEventListener("change", () => {
  if (els.f.type.value === "hotel") els.f.category.value = "فنادق";
  else if (els.f.category.value === "فنادق") els.f.category.value = "معالم أثرية";
  syncHotelFields();
});

els.form.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = els.f.name.value.trim();
  const city = els.f.city.value.trim();
  if (!name || !city) {
    showToast("الاسم والمدينة مطلوبان");
    (!name ? els.f.name : els.f.city).focus();
    return;
  }

  const type = els.f.type.value;
  const data = normalizePlace({
    id: editingId || uniqueId(slugify(name)),
    type,
    category: type === "hotel" ? "فنادق" : els.f.category.value,
    name,
    city,
    shortDescription: els.f.short.value,
    description: els.f.desc.value || els.f.short.value,
    image: els.f.image.value,
    images: els.f.images.value,
    imageSource: els.f.imageSource.value,
    mapUrl: els.f.mapUrl.value,
    contact: els.f.contact.value,
    pricePerNight: type === "hotel" ? els.f.price.value : null,
    currency: type === "hotel" ? els.f.currency.value : "",
    bookingStatus: type === "hotel" ? els.f.bookingStatus.value : "",
    bookingStartDate: type === "hotel" ? els.f.bookingStartDate.value : "",
    lat: els.f.lat.value,
    lng: els.f.lng.value,
    featured: editingId
      ? Boolean((places.find((p) => p.id === editingId) || {}).featured)
      : false
  });

  if (editingId) {
    places = places.map((p) => (p.id === editingId ? data : p));
    persist("تم حفظ التعديل ✓");
  } else {
    places.unshift(data);
    persist("تمت الإضافة ✓ تظهر الآن في الصفحة الرئيسية على هذا الجهاز");
  }
  resetForm();
});

els.cancelEditBtn.addEventListener("click", resetForm);

els.list.addEventListener("click", (event) => {
  const editBtn = event.target.closest("[data-edit]");
  const deleteBtn = event.target.closest("[data-delete]");
  if (editBtn) {
    const place = places.find((p) => p.id === editBtn.dataset.edit);
    if (place) fillForm(place);
  }
  if (deleteBtn) {
    const place = places.find((p) => p.id === deleteBtn.dataset.delete);
    if (!place) return;
    if (!window.confirm("حذف «" + place.name + "» نهائياً من هذا الجهاز؟")) return;
    places = places.filter((p) => p.id !== place.id);
    if (editingId === place.id) resetForm();
    persist("تم الحذف");
  }
});

els.search.addEventListener("input", renderList);

els.exportBtn.addEventListener("click", () => {
  const payload = {
    version: 1,
    updatedAt: new Date().toISOString().slice(0, 10),
    places
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "places.json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast("تم تصدير places.json — ارفعه إلى GitHub مكان data/places.json لنشره للجميع");
});

els.importBtn.addEventListener("click", () => els.importFile.click());

els.importFile.addEventListener("change", async () => {
  const file = els.importFile.files[0];
  els.importFile.value = "";
  if (!file) return;
  try {
    const text = await file.text();
    const imported = extractPlaces(JSON.parse(text));
    if (!imported || !imported.length) {
      showToast("الملف لا يحتوي بيانات صالحة");
      return;
    }
    if (!window.confirm("استيراد " + imported.length + " عنصراً سيستبدل البيانات الحالية على هذا الجهاز. متابعة؟")) return;
    places = imported;
    resetForm();
    persist("تم الاستيراد ✓");
  } catch (err) {
    showToast("تعذر قراءة الملف — تأكد أنه ملف JSON صحيح");
  }
});

els.resetBtn.addEventListener("click", async () => {
  if (!window.confirm("إعادة التعيين ستحذف كل إضافاتك وتعديلاتك على هذا الجهاز وتعيد البيانات الأولية. متابعة؟")) return;
  clearLocalPlaces();
  try {
    places = await fetchSeedPlaces();
    els.sourceHint.textContent = "أنت تعرض البيانات الأولية المنشورة (data/places.json). أي تعديل جديد سيُحفظ في هذا الجهاز.";
    resetForm();
    render();
    showToast("تمت إعادة التعيين للبيانات الأولية");
  } catch (err) {
    showToast("تعذر تحميل البيانات الأولية");
  }
});

(async function init() {
  try {
    const result = await loadPlaces();
    places = result.places;
    els.sourceHint.textContent = result.source === "local"
      ? "أنت تعرض بيانات معدّلة محفوظة في هذا الجهاز. صدّرها وارفعها إلى GitHub لنشرها للجميع."
      : "أنت تعرض البيانات الأولية المنشورة (data/places.json). أي تعديل سيُحفظ في هذا الجهاز أولاً.";
  } catch (err) {
    els.sourceHint.textContent =
      "تعذر تحميل البيانات. إذا فتحت الملف مباشرة من جهازك، شغّل خادماً محلياً بسيطاً كما هو موضح في ملف README.";
  }
  render();
})();
