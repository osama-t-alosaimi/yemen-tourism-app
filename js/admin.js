/* Yemen Tourism App — admin panel.
   Edits are saved to localStorage on this device and appear immediately on
   the home page. To publish for everyone, export the JSON and commit it to
   GitHub as data/places.json. */

let places = [];
let editingId = null;
/* Published seed dataVersion this device's data is based on; exports
   bump it so other devices merge the newly published data. */
let currentSeedVersion = 0;
/* Photos chosen from this device (compressed data URLs), in display
   order. Kept separately from URL fields so editing never loses them. */
let uploadedImages = [];
let uploadingPhotos = false;
const MAX_UPLOADED_PHOTOS = 12;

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
  photoFiles: document.getElementById("fPhotoFiles"),
  uploadPreview: document.getElementById("uploadPreview"),
  uploadStatus: document.getElementById("uploadStatus"),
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
    rooms: document.getElementById("fRooms"),
    starRating: document.getElementById("fStarRating"),
    googleRating: document.getElementById("fGoogleRating"),
    amenities: document.getElementById("fAmenities"),
    founded: document.getElementById("fFounded"),
    history: document.getElementById("fHistory"),
    architecture: document.getElementById("fArchitecture"),
    significance: document.getElementById("fSignificance"),
    facts: document.getElementById("fFacts"),
    sources: document.getElementById("fSources"),
    lat: document.getElementById("fLat"),
    lng: document.getElementById("fLng")
  }
};

/* Save a candidate list first and only adopt it when localStorage
   accepts it. On quota failure the current data and the form stay
   untouched, so nothing is lost silently. */
function tryPersist(nextPlaces, message, seedVersion) {
  try {
    saveLocalPlaces(nextPlaces, seedVersion);
  } catch (err) {
    const warning = "تعذر الحفظ: مساحة تخزين المتصفح ممتلئة، غالباً بسبب كثرة الصور المرفوعة أو كبر حجمها. " +
      "لم تُحفظ التغييرات ولم تُفقد بياناتك الحالية. احذف بعض الصور أو قلّل عددها ثم حاول مرة أخرى، " +
      "وصدّر البيانات JSON كنسخة احتياطية.";
    if (els.uploadStatus) {
      els.uploadStatus.textContent = "⚠️ " + warning;
      els.uploadStatus.classList.add("warning");
    }
    window.alert(warning);
    return false;
  }
  places = nextPlaces;
  render();
  if (message) showToast(message);
  return true;
}

function formatBytes(bytes) {
  if (!bytes) return "0 كيلوبايت";
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + " كيلوبايت";
  return (bytes / (1024 * 1024)).toFixed(1) + " ميجابايت";
}

function uploadedBytes() {
  return uploadedImages.reduce((sum, item) => sum + dataUrlByteSize(item.src), 0);
}

function renderUploadPreview(statusMessage) {
  if (!els.uploadPreview) return;
  els.uploadPreview.innerHTML = uploadedImages.map((item, i) =>
    '<div class="upload-item">' +
      '<img src="' + escapeHtml(item.src) + '" alt="" loading="lazy" decoding="async">' +
      '<span class="upload-name" title="' + escapeHtml(item.name) + '">' +
        (i === 0 && !els.f.image.value.trim() ? "الرئيسية · " : "") + escapeHtml(item.name) +
      "</span>" +
      '<div class="upload-actions">' +
        '<button type="button" data-upload-move="-1" data-upload-index="' + i + '"' +
          (i === 0 ? " disabled" : "") + ' title="تقديم الصورة">⬆ قبل</button>' +
        '<button type="button" data-upload-move="1" data-upload-index="' + i + '"' +
          (i === uploadedImages.length - 1 ? " disabled" : "") + ' title="تأخير الصورة">⬇ بعد</button>' +
        '<button type="button" data-upload-delete="' + i + '" title="حذف الصورة">🗑️</button>' +
      "</div>" +
    "</div>"
  ).join("");

  const bytes = uploadedBytes();
  const warnings = [];
  if (uploadedImages.length >= MAX_UPLOADED_PHOTOS) {
    warnings.push("وصلت للحد الأقصى " + MAX_UPLOADED_PHOTOS + " صورة لهذا العنصر");
  }
  if (bytes > 2.5 * 1024 * 1024) {
    warnings.push("حجم الصور كبير وقد يمتلئ تخزين المتصفح؛ قلّل عدد الصور إن أمكن");
  }
  els.uploadStatus.textContent = statusMessage ||
    (uploadedImages.length
      ? uploadedImages.length + " صورة من الجهاز · الحجم بعد الضغط تقريباً " + formatBytes(bytes)
      : "");
  els.uploadStatus.classList.toggle("warning", warnings.length > 0);
  if (warnings.length && !statusMessage) {
    els.uploadStatus.textContent += " ⚠️ " + warnings.join("؛ ");
  }
}

/* Compress one device photo in the browser: max dimension ~1200px,
   JPEG, stepping quality/size down until it is a reasonable size for
   localStorage. Returns a data URL; the original file is untouched. */
async function compressPhoto(file) {
  let bitmap = null;
  let objectUrl = "";
  try {
    if (window.createImageBitmap) {
      bitmap = await createImageBitmap(file);
    } else {
      objectUrl = URL.createObjectURL(file);
      bitmap = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = objectUrl;
      });
    }
    const sourceWidth = bitmap.width || bitmap.naturalWidth;
    const sourceHeight = bitmap.height || bitmap.naturalHeight;
    const attempts = [
      { max: 1200, quality: 0.82 },
      { max: 1200, quality: 0.72 },
      { max: 1000, quality: 0.68 },
      { max: 850, quality: 0.62 }
    ];
    let result = "";
    for (const attempt of attempts) {
      const size = fitImageDimensions(sourceWidth, sourceHeight, attempt.max);
      const canvas = document.createElement("canvas");
      canvas.width = size.width;
      canvas.height = size.height;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, size.width, size.height);
      ctx.drawImage(bitmap, 0, 0, size.width, size.height);
      result = canvas.toDataURL("image/jpeg", attempt.quality);
      if (dataUrlByteSize(result) <= 450 * 1024) break;
    }
    return result;
  } finally {
    if (bitmap && typeof bitmap.close === "function") bitmap.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

async function handlePhotoFiles(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length || uploadingPhotos) return;
  uploadingPhotos = true;
  els.photoFiles.disabled = true;
  els.saveBtn.disabled = true;
  const errors = [];
  try {
    for (const file of files) {
      if (uploadedImages.length >= MAX_UPLOADED_PHOTOS) {
        errors.push("توقفنا عند " + MAX_UPLOADED_PHOTOS + " صورة كحد أقصى للعنصر");
        break;
      }
      if (!file.type || !file.type.startsWith("image/")) {
        errors.push("«" + file.name + "» ليس صورة");
        continue;
      }
      renderUploadPreview("جارٍ ضغط الصورة «" + file.name + "»…");
      try {
        const src = await compressPhoto(file);
        uploadedImages.push({ src, name: file.name || "صورة من الجهاز" });
        renderUploadPreview();
      } catch (err) {
        errors.push("تعذر قراءة «" + file.name + "»");
      }
    }
  } finally {
    uploadingPhotos = false;
    els.photoFiles.disabled = false;
    els.saveBtn.disabled = false;
    els.photoFiles.value = "";
    renderUploadPreview(errors.length ? "⚠️ " + errors.join("؛ ") : "");
    if (errors.length) els.uploadStatus.classList.add("warning");
  }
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
  document.querySelectorAll(".place-field").forEach((field) => {
    field.classList.toggle("hidden", isHotel);
  });
}

function resetForm() {
  editingId = null;
  uploadedImages = [];
  els.form.reset();
  if (els.photoFiles) els.photoFiles.value = "";
  renderUploadPreview();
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
  els.f.founded.value = place.founded || "";
  els.f.history.value = place.history || "";
  els.f.architecture.value = place.architecture || "";
  els.f.significance.value = place.significance || "";
  els.f.facts.value = (place.facts || []).join("\n");
  els.f.sources.value = (place.sources || [])
    .map((src) => (src.title ? src.title + " | " : "") + src.url).join("\n");
  const allImages = placeImages(place);
  /* Device-uploaded photos (data URLs) return to the upload preview so
     they can be reordered/deleted and are preserved on save. URL photos
     stay in the link fields. */
  uploadedImages = allImages
    .filter((src) => src.startsWith("data:"))
    .map((src, i) => ({ src, name: "صورة محفوظة من الجهاز " + (i + 1) }));
  els.f.image.value = place.image && !place.image.startsWith("data:") ? place.image : "";
  els.f.images.value = allImages
    .filter((src) => src !== place.image && !src.startsWith("data:"))
    .join("\n");
  renderUploadPreview();
  els.f.imageSource.value = place.imageSource;
  els.f.mapUrl.value = place.mapUrl;
  els.f.contact.value = place.contact;
  els.f.price.value = place.pricePerNight === null ? "" : place.pricePerNight;
  els.f.currency.value = place.currency || "";
  els.f.bookingStatus.value = place.bookingStatus || "";
  els.f.bookingStartDate.value = place.bookingStartDate || "";
  els.f.starRating.value = place.starRating || "";
  els.f.googleRating.value = place.googleRating || "";
  els.f.amenities.value = (place.amenities || []).join("\n");
  els.f.rooms.value = (place.rooms || []).map((r) =>
    [r.name, r.price || "", r.capacity || "", r.available === false ? "محجوزة" : "متاحة"].join(" | ")).join("\n");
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

els.photoFiles.addEventListener("change", () => handlePhotoFiles(els.photoFiles.files));

els.uploadPreview.addEventListener("click", (event) => {
  const deleteBtn = event.target.closest("[data-upload-delete]");
  const moveBtn = event.target.closest("[data-upload-move]");
  if (deleteBtn) {
    uploadedImages.splice(Number(deleteBtn.dataset.uploadDelete), 1);
    renderUploadPreview();
    return;
  }
  if (moveBtn) {
    const index = Number(moveBtn.dataset.uploadIndex);
    const target = index + Number(moveBtn.dataset.uploadMove);
    if (target < 0 || target >= uploadedImages.length) return;
    const moved = uploadedImages.splice(index, 1)[0];
    uploadedImages.splice(target, 0, moved);
    renderUploadPreview();
  }
});

els.f.image.addEventListener("input", () => renderUploadPreview());

els.f.type.addEventListener("change", () => {
  if (els.f.type.value === "hotel") els.f.category.value = "فنادق";
  else if (els.f.category.value === "فنادق") els.f.category.value = "معالم أثرية";
  syncHotelFields();
});

els.form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (uploadingPhotos) {
    showToast("انتظر انتهاء ضغط الصور ثم احفظ");
    return;
  }
  const name = els.f.name.value.trim();
  const city = els.f.city.value.trim();
  if (!name || !city) {
    showToast("الاسم والمدينة مطلوبان");
    (!name ? els.f.name : els.f.city).focus();
    return;
  }

  const type = els.f.type.value;
  const mergedImages = mergeFormImages(
    els.f.image.value,
    uploadedImages.map((item) => item.src),
    els.f.images.value
  );
  const data = normalizePlace({
    id: editingId || uniqueId(slugify(name)),
    type,
    category: type === "hotel" ? "فنادق" : els.f.category.value,
    name,
    city,
    shortDescription: els.f.short.value,
    description: els.f.desc.value || els.f.short.value,
    founded: type === "hotel" ? "" : els.f.founded.value,
    history: type === "hotel" ? "" : els.f.history.value,
    architecture: type === "hotel" ? "" : els.f.architecture.value,
    significance: type === "hotel" ? "" : els.f.significance.value,
    facts: type === "hotel" ? [] : els.f.facts.value,
    sources: type === "hotel" ? [] : els.f.sources.value.split(/\r?\n/)
      .map((line) => {
        const parts = line.split("|").map((part) => part.trim());
        return parts.length > 1
          ? { title: parts[0], url: parts.slice(1).join("|") }
          : { title: "", url: parts[0] || "" };
      })
      .filter((src) => /^https?:\/\//i.test(src.url)),
    imageCredits: editingId
      ? ((places.find((p) => p.id === editingId) || {}).imageCredits || [])
      : [],
    socialLinks: editingId
      ? ((places.find((p) => p.id === editingId) || {}).socialLinks || [])
      : [],
    image: mergedImages.image,
    images: mergedImages.images,
    imageSource: els.f.imageSource.value,
    mapUrl: els.f.mapUrl.value,
    contact: els.f.contact.value,
    pricePerNight: type === "hotel" ? els.f.price.value : null,
    currency: type === "hotel" ? els.f.currency.value : "",
    bookingStatus: type === "hotel" ? els.f.bookingStatus.value : "",
    bookingStartDate: type === "hotel" ? els.f.bookingStartDate.value : "",
    starRating: type === "hotel" ? Number(els.f.starRating.value) || 0 : 0,
    googleRating: type === "hotel" ? els.f.googleRating.value.trim() : "",
    amenities: type === "hotel" ? els.f.amenities.value.split("\n")
      .map((a) => a.trim()).filter(Boolean) : [],
    nearestLandmark: editingId
      ? ((places.find((p) => p.id === editingId) || {}).nearestLandmark || null) : null,
    rooms: type === "hotel" ? els.f.rooms.value.split("\n").map((line) => {
      const parts = line.split("|").map((s) => s.trim());
      if (!parts[0]) return null;
      return { name: parts[0], price: Number(parts[1]) || null,
        capacity: parts[2] || "", available: !/محجوز/.test(parts[3] || "") };
    }).filter(Boolean) : [],
    lat: els.f.lat.value,
    lng: els.f.lng.value,
    featured: editingId
      ? Boolean((places.find((p) => p.id === editingId) || {}).featured)
      : false
  });

  const nextPlaces = editingId
    ? places.map((p) => (p.id === editingId ? data : p))
    : [data].concat(places);
  if (placesStorageBytes(nextPlaces) > 4.5 * 1024 * 1024) {
    const proceed = window.confirm(
      "حجم البيانات مع الصور المرفوعة كبير وقد يتجاوز مساحة تخزين المتصفح. " +
      "إن فشل الحفظ ستبقى بياناتك الحالية كما هي. متابعة المحاولة؟"
    );
    if (!proceed) return;
  }
  const saved = tryPersist(nextPlaces, editingId
    ? "تم حفظ التعديل ✓"
    : "تمت الإضافة ✓ تظهر الآن في الصفحة الرئيسية على هذا الجهاز");
  if (saved) resetForm();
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
    const saved = tryPersist(places.filter((p) => p.id !== place.id), "تم الحذف");
    if (saved && editingId === place.id) resetForm();
  }
});

els.search.addEventListener("input", renderList);

els.exportBtn.addEventListener("click", () => {
  const payload = {
    version: 1,
    /* Bump the seed version so devices holding older local data merge
       this published file instead of shadowing it. */
    dataVersion: currentSeedVersion + 1,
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
    const parsed = JSON.parse(text);
    const imported = extractPlaces(parsed);
    if (!imported || !imported.length) {
      showToast("الملف لا يحتوي بيانات صالحة");
      return;
    }
    if (!window.confirm("استيراد " + imported.length + " عنصراً سيستبدل البيانات الحالية على هذا الجهاز. متابعة؟")) return;
    /* Keep the imported file's dataVersion so an older published seed
       does not immediately merge over the import. */
    const importedVersion = dataVersionOf(parsed);
    if (tryPersist(imported, "تم الاستيراد ✓", importedVersion)) {
      currentSeedVersion = importedVersion;
      resetForm();
    }
  } catch (err) {
    showToast("تعذر قراءة الملف — تأكد أنه ملف JSON صحيح");
  }
});

els.resetBtn.addEventListener("click", async () => {
  if (!window.confirm("إعادة التعيين ستحذف كل إضافاتك وتعديلاتك على هذا الجهاز وتعيد البيانات الأولية. متابعة؟")) return;
  clearLocalPlaces();
  try {
    const seed = await fetchSeedData();
    places = seed.places;
    currentSeedVersion = seed.dataVersion;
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
    currentSeedVersion = result.seedVersion || 0;
    els.sourceHint.textContent = result.source === "local"
      ? "أنت تعرض بيانات معدّلة محفوظة في هذا الجهاز. صدّرها وارفعها إلى GitHub لنشرها للجميع."
      : result.source === "merged"
        ? "حُدّثت البيانات المنشورة ودمجت مع إضافاتك المحلية في هذا الجهاز (الفنادق والصور المرفوعة محفوظة). صدّرها وارفعها إلى GitHub لنشرها للجميع."
        : "أنت تعرض البيانات الأولية المنشورة (data/places.json). أي تعديل سيُحفظ في هذا الجهاز أولاً.";
  } catch (err) {
    els.sourceHint.textContent =
      "تعذر تحميل البيانات. إذا فتحت الملف مباشرة من جهازك، شغّل خادماً محلياً بسيطاً كما هو موضح في ملف README.";
  }
  render();
})();
