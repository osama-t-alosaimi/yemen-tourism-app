/* Yemen Tourism App — visitor features: Arabic narration,
   legitimate video embeds/links, and smart Wikipedia search for a
   landmark that is not in the app yet. Narration is bundled as audio
   sprites (audio/sprite-*.mp3 + audio/index.json); videos stay on
   their original platforms. */
(function () {
  "use strict";

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /* ---------- Arabic text-to-speech ---------- */
  /* Two engines: (1) the device Arabic voice when installed;
     (2) an online Arabic voice streamed sentence by sentence, so
     reading works on phones with no Arabic voice installed (the
     common Samsung case). The online endpoint is Google Translate's
     public TTS stream; it is not an officially documented API, may
     change or stop, and should be replaced with an official TTS API
     (e.g. Google Cloud TTS / Azure Speech) before commercial launch.
     Text is sent only when the visitor presses play. */
  let speaking = false;
  let paused = false;
  let audioQueue = [];
  let audioEl = null;
  let audioMode = false;
  let spriteIndexPromise = null;
  let spriteEnd = null;
  let spriteTimer = null;

  function arabicVoice() {
    if (!("speechSynthesis" in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    return voices.find((v) => /^ar([-_]|$)/i.test((v.lang || "").replace("_", "-"))) ||
      voices.find((v) => /arabic|العربية/i.test(v.name || "")) || null;
  }

  /* Voices load asynchronously on Android; wait for voiceschanged
     (with a timeout) before deciding there is no Arabic voice. */
  function waitForArabicVoice(timeoutMs) {
    return new Promise((resolve) => {
      const found = arabicVoice();
      if (found || !("speechSynthesis" in window)) { resolve(found); return; }
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        window.speechSynthesis.onvoiceschanged = null;
        resolve(arabicVoice());
      };
      window.speechSynthesis.onvoiceschanged = () => { if (arabicVoice()) finish(); };
      window.speechSynthesis.getVoices();
      setTimeout(finish, timeoutMs || 1800);
    });
  }

  function clearSpriteWatch() {
    if (spriteTimer) { clearInterval(spriteTimer); spriteTimer = null; }
    spriteEnd = null;
    if (audioEl) audioEl.ontimeupdate = null;
  }

  function finishAudio() {
    clearSpriteWatch();
    if (audioEl) audioEl.pause();
    audioQueue = [];
    audioMode = false;
    speaking = false;
    paused = false;
    updateSpeechButton();
  }

  function stopSpeech() {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    clearSpriteWatch();
    if (audioEl) { audioEl.pause(); audioEl.removeAttribute("src"); audioEl.load(); }
    audioQueue = [];
    audioMode = false;
    speaking = false;
    paused = false;
    updateSpeechButton();
  }

  function updateSpeechButton() {
    const btn = document.getElementById("speechBtn");
    if (!btn) return;
    btn.textContent = !speaking ? "🔊 استمع للوصف"
      : paused ? "▶️ استئناف القراءة" : "⏸️ إيقاف مؤقت";
    const stop = document.getElementById("speechStopBtn");
    if (stop) stop.classList.toggle("hidden", !speaking);
  }

  function speechText(place) {
    const parts = [place.name, place.description];
    if (place.founded) parts.push("متى بُني؟ " + place.founded);
    if (place.history) parts.push("قصته عبر التاريخ. " + place.history);
    if (place.architecture) parts.push(place.architecture);
    if (place.significance) parts.push("أهميته التراثية. " + place.significance);
    if (place.facts && place.facts.length) {
      parts.push("حقائق سريعة. " + place.facts.join(". "));
    }
    return parts.filter(Boolean).join("\n");
  }

  /* Split into sentence-sized chunks: long single utterances stall on
     some Android voices, and the online stream caps request length. */
  function chunkText(text, max) {
    const limit = max || 180;
    const sentences = String(text).split(/(?<=[.!؟\n])\s+/).filter(Boolean);
    const chunks = [];
    let current = "";
    const pushLong = (s) => {
      let rest = s;
      while (rest.length > limit) {
        let cut = rest.lastIndexOf(" ", limit);
        if (cut < 40) cut = limit;
        chunks.push(rest.slice(0, cut).trim());
        rest = rest.slice(cut).trim();
      }
      if (rest) chunks.push(rest);
    };
    sentences.forEach((s) => {
      if (s.length > limit) {
        if (current) { chunks.push(current.trim()); current = ""; }
        pushLong(s);
      } else if ((current + " " + s).length > limit && current) {
        chunks.push(current.trim());
        current = s;
      } else {
        current = current ? current + " " + s : s;
      }
    });
    if (current.trim()) chunks.push(current.trim());
    return chunks.filter(Boolean);
  }

  function onlineTtsUrl(chunk) {
    return "https://translate.google.com/translate_tts?ie=UTF-8&tl=ar&client=tw-ob&q=" +
      encodeURIComponent(chunk);
  }

  function playNextChunk(note) {
    if (!audioMode) return;
    const chunk = audioQueue.shift();
    if (!chunk) {
      speaking = false; paused = false; audioMode = false;
      updateSpeechButton();
      return;
    }
    if (!audioEl) audioEl = new Audio();
    audioEl.src = onlineTtsUrl(chunk);
    audioEl.onended = () => playNextChunk(note);
    audioEl.onerror = () => {
      speaking = false; paused = false; audioMode = false; audioQueue = [];
      updateSpeechButton();
      if (note) note.textContent = "تعذر تشغيل التعليق الصوتي الآن. تحقق من اتصالك بالإنترنت وحاول مرة أخرى.";
    };
    audioEl.play().catch(() => { if (audioEl.onerror) audioEl.onerror(); });
  }

  /* Bundled narration lives in ~6 sprite files; audio/index.json maps
     each landmark id to {file, start, duration} inside its sprite. */
  function loadSpriteIndex() {
    if (!spriteIndexPromise) {
      spriteIndexPromise = fetch("audio/index.json")
        .then((r) => { if (!r.ok) throw new Error("index"); return r.json(); })
        .catch(() => null);
    }
    return spriteIndexPromise;
  }

  function watchSpriteEnd(end) {
    clearSpriteWatch();
    spriteEnd = end;
    const check = () => {
      if (spriteEnd == null || !audioEl || paused) return;
      if (audioEl.currentTime >= spriteEnd - 0.05) finishAudio();
    };
    if (audioEl) audioEl.ontimeupdate = check;
    spriteTimer = setInterval(check, 100);
  }

  /* Installed APK: each landmark has its OWN bundled AAC file
     (audio/<id>.m4a). Play it directly from local assets — no sprite
     seeking, no network. This is the reliable path on Samsung. */
  function playBundledFile(place, note) {
    return new Promise((resolve) => {
      if (!audioEl) audioEl = new Audio();
      let settled = false;
      const done = (v) => { if (!settled) { settled = true; resolve(v); } };
      audioEl.onplaying = () => {
        audioMode = true; audioQueue = []; speaking = true; paused = false;
        if (note) note.textContent = "يُقرأ الوصف بصوت عربي مسجل.";
        done(true);
      };
      audioEl.onended = finishAudio;
      audioEl.onerror = () => done(false);
      audioEl.preload = "auto";
      audioEl.src = "audio/" + encodeURIComponent(place.id) + ".m4a";
      audioEl.load();
      audioEl.play().catch(() => {});
      setTimeout(() => done(false), 15000);
    });
  }

  async function playSpriteAudio(place, note) {
    if (!place || !place.id) return false;
    const inApp = location.hostname === "appassets.androidplatform.net" ||
      /YemenTourismApp/.test(navigator.userAgent || "");
    if (inApp && await playBundledFile(place, note)) return true;
    const index = await loadSpriteIndex();
    const entry = index && index[place.id];
    if (!entry || !entry.file) return false;
    const start = Number(entry.start) || 0;
    const duration = Number(entry.duration) || 0;
    if (!(duration > 0)) return false;
    if (!audioEl) audioEl = new Audio();
    /* jsDelivr mirror first (github.io is blocked/slow for some
       visitors), then the bundled/local copy. No media fragment:
       Samsung WebView often fails seeking via #t= in big sprites;
       seek explicitly once metadata loads instead. */
    const sources = [
      "https://cdn.jsdelivr.net/gh/osama-t-alosaimi/yemen-tourism-app@main/audio/" +
        encodeURIComponent(entry.file),
      "audio/" + encodeURIComponent(entry.file)
    ];
    for (const src of sources) {
      const ok = await new Promise((resolve) => {
        let settled = false;
        const done = (v) => { if (!settled) { settled = true; resolve(v); } };
        audioEl.onplaying = () => {
          audioMode = true;
          audioQueue = [];
          speaking = true;
          paused = false;
          watchSpriteEnd(start + duration);
          if (note) note.textContent = "يُقرأ الوصف بصوت عربي مسجل.";
          done(true);
        };
        audioEl.onloadedmetadata = () => {
          try { audioEl.currentTime = start; } catch (e) { /* seek */ }
          audioEl.play().catch(() => {});
        };
        audioEl.onended = finishAudio;
        audioEl.onerror = () => done(false);
        audioEl.preload = "auto";
        audioEl.src = src;
        audioEl.load();
        setTimeout(() => done(false), 25000);
      });
      if (ok) return true;
      clearSpriteWatch();
    }
    return false;
  }

  async function toggleSpeech(place) {
    const note = document.getElementById("speechNote");
    if (speaking && !paused) {
      if (audioMode && audioEl) audioEl.pause();
      else if ("speechSynthesis" in window) window.speechSynthesis.pause();
      paused = true;
      updateSpeechButton();
      return;
    }
    if (speaking && paused) {
      if (audioMode && audioEl) audioEl.play().catch(() => {});
      else if ("speechSynthesis" in window) window.speechSynthesis.resume();
      paused = false;
      updateSpeechButton();
      return;
    }
    if (note) note.textContent = "جارٍ تجهيز الصوت…";
    /* First choice: the pre-generated Arabic narration bundled with
       the app as audio sprites — works on every phone, including
       Samsung devices with no Arabic voice installed, and offline
       once cached. Falls back to device/online voices if missing. */
    const localOk = await playSpriteAudio(place, note);
    if (localOk) { updateSpeechButton(); return; }
    const voice = await waitForArabicVoice(1800);
    const chunks = chunkText(speechText(place));
    speaking = true;
    paused = false;
    if (voice) {
      audioMode = false;
      if (note) note.textContent = "";
      window.speechSynthesis.cancel();
      chunks.forEach((chunk, i) => {
        const utter = new SpeechSynthesisUtterance(chunk);
        utter.voice = voice;
        utter.lang = voice.lang || "ar";
        utter.rate = 0.95;
        if (i === chunks.length - 1) {
          utter.onend = () => { speaking = false; paused = false; updateSpeechButton(); };
        }
        utter.onerror = () => { speaking = false; paused = false; updateSpeechButton(); };
        window.speechSynthesis.speak(utter);
      });
    } else {
      /* No Arabic voice on the device: stream the online Arabic voice. */
      audioMode = true;
      audioQueue = chunks.slice();
      if (note) note.textContent = "يُقرأ الوصف بصوت عربي عبر الإنترنت.";
      playNextChunk(note);
    }
    updateSpeechButton();
  }

  function speechHtml() {
    return '<div class="speech-row">' +
      '<button type="button" class="btn gold" id="speechBtn">🔊 استمع للوصف</button>' +
      '<button type="button" class="btn ghost hidden" id="speechStopBtn">⏹️ إيقاف</button>' +
      '<p class="speech-note" id="speechNote" aria-live="polite"></p></div>';
  }

  function mountSpeech(place) {
    const btn = document.getElementById("speechBtn");
    if (!btn) return;
    btn.addEventListener("click", () => toggleSpeech(place));
    const stop = document.getElementById("speechStopBtn");
    if (stop) stop.addEventListener("click", stopSpeech);
    /* Warm up the voice list so the Arabic check is accurate. */
    if ("speechSynthesis" in window) window.speechSynthesis.getVoices();
  }

  /* ---------- Videos (legitimate embeds/links only) ---------- */
  function youtubeId(url) {
    const m = String(url || "").match(
      /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/i);
    return m ? m[1] : null;
  }

  function videosHtml(place) {
    const videos = (place.videos || []).filter((v) => /^https:\/\//i.test(v.url || ""));
    if (!videos.length) return "";
    const items = videos.map((v) => {
      const id = youtubeId(v.url);
      const title = esc(v.title || place.name);
      const source = v.source ? '<span class="video-source">' + esc(v.source) + "</span>" : "";
      if (id) {
        return '<figure class="video-item"><div class="video-frame">' +
          '<iframe src="https://www.youtube-nocookie.com/embed/' + esc(id) +
          '" title="' + title + '" loading="lazy" allowfullscreen ' +
          'referrerpolicy="strict-origin-when-cross-origin" ' +
          'allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"></iframe>' +
          "</div><figcaption>" + title + source + "</figcaption></figure>";
      }
      return '<a class="social-card" href="' + esc(v.url) + '" target="_blank" rel="noopener">' +
        '<span class="social-platform">🎬 فيديو</span>' +
        '<span class="social-title">' + title + "</span>" + source + "</a>";
    }).join("");
    return '<section class="detail-section videos-section"><h3>🎬 فيديوهات عن المكان</h3>' +
      '<p class="social-note">فيديوهات من منصاتها الأصلية، تُعرض دون نسخها.</p>' +
      '<div class="videos-list">' + items + "</div></section>";
  }

  /* ---------- Smart search: landmark not in the app yet ---------- */
  /* Arabic Wikipedia public API (CORS-enabled): search, then summary
     with thumbnail. On failure we say so plainly and invent nothing. */
  async function wikiSearch(query) {
    const searchUrl = "https://ar.wikipedia.org/w/api.php?action=query&list=search" +
      "&srsearch=" + encodeURIComponent(query + " اليمن") +
      "&srlimit=5&format=json&origin=*";
    const res = await fetch(searchUrl);
    if (!res.ok) throw new Error("wiki search HTTP " + res.status);
    const data = await res.json();
    const hits = (data.query && data.query.search) || [];
    if (!hits.length) return null;
    const title = hits[0].title;
    const sumRes = await fetch(
      "https://ar.wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(title));
    if (!sumRes.ok) throw new Error("wiki summary HTTP " + sumRes.status);
    const sum = await sumRes.json();
    return {
      title: sum.title || title,
      extract: sum.extract || "",
      image: (sum.thumbnail && sum.thumbnail.source) ||
        (sum.originalimage && sum.originalimage.source) || "",
      pageUrl: (sum.content_urls && sum.content_urls.desktop &&
        sum.content_urls.desktop.page) ||
        "https://ar.wikipedia.org/wiki/" + encodeURIComponent(title),
      lat: sum.coordinates ? sum.coordinates.lat : null,
      lng: sum.coordinates ? sum.coordinates.lon : null
    };
  }

  function externalSearchLinks(query) {
    const q = encodeURIComponent(query + " اليمن");
    return '<div class="smart-links">' +
      '<a class="source-badge" target="_blank" rel="noopener" href="https://www.google.com/search?q=' + q + '">🔎 بحث الويب</a>' +
      '<a class="source-badge" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=' + q + '">🎬 يوتيوب</a>' +
      '<a class="source-badge" target="_blank" rel="noopener" href="https://www.instagram.com/explore/search/keyword/?q=' + q + '">📷 إنستغرام</a>' +
      "</div>";
  }

  /* mount: element, query: search text, onAdd(place): persist locally */
  function mountSmartSearch(mount, query, onAdd) {
    if (!mount) return;
    mount.innerHTML =
      '<div class="smart-search">' +
      "<h3>لم تجد «" + esc(query) + "» في التطبيق بعد؟</h3>" +
      "<p>ابحث عنه الآن مباشرة، وإذا وجدته اقترح إضافته وسنراجعه ونضيفه بعد التحقق منه.</p>" +
      '<button type="button" class="btn gold" id="smartSearchBtn">🔎 ابحث عنه الآن</button>' +
      '<div id="smartSearchResult" aria-live="polite"></div></div>';
    const btn = mount.querySelector("#smartSearchBtn");
    const result = mount.querySelector("#smartSearchResult");
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      result.innerHTML = '<p class="smart-status">جارٍ البحث في ويكيبيديا العربية…</p>';
      try {
        const hit = await wikiSearch(query);
        if (!hit) {
          result.innerHTML = '<p class="smart-status">لم نجد نتيجة مطابقة في ويكيبيديا العربية. ' +
            "جرّب صياغة أخرى، أو ابحث في:</p>" + externalSearchLinks(query);
          return;
        }
        result.innerHTML =
          '<article class="smart-card">' +
          (hit.image ? '<img class="smart-img" src="' + esc(hit.image) +
            '" alt="' + esc(hit.title) + '" loading="lazy" onerror="this.remove()">' : "") +
          "<h4>" + esc(hit.title) + "</h4>" +
          "<p>" + esc(hit.extract) + "</p>" +
          '<p class="smart-source">المصدر: <a href="' + esc(hit.pageUrl) +
          '" target="_blank" rel="noopener">ويكيبيديا العربية</a></p>' +
          externalSearchLinks(query) +
          '<button type="button" class="btn gold" id="smartAddBtn">➕ اقترح إضافته للتطبيق</button>' +
          '<p class="smart-note" id="smartSuggestStatus"></p></article>';
        const addBtn = result.querySelector("#smartAddBtn");
        addBtn.addEventListener("click", () => {
          const place = {
            id: "wiki-" + hit.title.replace(/\s+/g, "-"),
            type: "place",
            category: "معالم أثرية",
            name: hit.title,
            city: "أضفته أنت",
            shortDescription: hit.extract.slice(0, 140),
            description: hit.extract,
            image: hit.image,
            images: hit.image ? [hit.image] : [],
            imageSource: hit.pageUrl,
            imageCredits: hit.image ? [{
              url: hit.image, title: hit.title, author: "ويكيبيديا العربية",
              license: "", pageUrl: hit.pageUrl
            }] : [],
            lat: hit.lat, lng: hit.lng,
            mapUrl: "", contact: "", featured: false,
            founded: "", history: "", architecture: "", significance: "",
            facts: [], videos: [], socialLinks: [],
            sources: [{ title: "ويكيبيديا العربية – " + hit.title, url: hit.pageUrl }]
          };
          addBtn.disabled = true;
          addBtn.textContent = "جارٍ إرسال الاقتراح…";
          const cfg = window.YEMEN_AUTH_CONFIG || {};
          fetch(String(cfg.SUPABASE_URL || "").replace(/\/$/, "") +
            "/rest/v1/place_suggestions", {
            method: "POST",
            headers: {
              "apikey": cfg.SUPABASE_ANON_KEY || "",
              "Content-Type": "application/json",
              "Prefer": "return=minimal"
            },
            body: JSON.stringify({
              name: hit.title,
              summary: hit.extract,
              source_url: hit.pageUrl,
              image_url: hit.image || null,
              lat: hit.lat, lng: hit.lng
            })
          }).then((res) => {
            if (!res.ok) throw new Error("suggest failed");
            onAdd(place);
            addBtn.textContent = "✓ وصل اقتراحك — قيد المراجعة";
            const st = result.querySelector("#smartSuggestStatus");
            if (st) st.textContent =
              "شكراً لك. سنتحقق من المكان وصوره وتاريخه، وإذا ثبتت صحته نضيفه لجميع الزوار.";
          }).catch(() => {
            addBtn.disabled = false;
            addBtn.textContent = "➕ اقترح إضافته للتطبيق";
            const st = result.querySelector("#smartSuggestStatus");
            if (st) st.textContent = "تعذر إرسال الاقتراح الآن، حاول مرة أخرى.";
          });
        });
      } catch (err) {
        result.innerHTML = '<p class="smart-status">تعذر الجلب الآن (اتصال أو خدمة). ' +
          "لم نعرض أي نتيجة غير مؤكدة. يمكنك البحث في:</p>" + externalSearchLinks(query);
      } finally {
        btn.disabled = false;
      }
    });
  }

  window.YemenFeatures = {
    speechHtml, mountSpeech, stopSpeech, videosHtml, mountSmartSearch,
    /* exposed for tests */
    _chunkText: chunkText, _youtubeId: youtubeId
  };
})();
