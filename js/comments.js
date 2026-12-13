/* Yemen Tourism App — visitor comments on landmark detail pages.
 *
 * Comments are public: everyone reads them, signed-in visitors who pressed
 * the heart (favorite) on the landmark can write one under their account
 * name, and authors can delete their own comment. Storage is a Supabase
 * table `comments` reached over PostgREST with the same public config as
 * sign-in (js/auth-config.js); row-level security does the enforcement
 * (see README: public read, insert/delete for the owner only).
 *
 * Until Supabase is configured the section honestly says comments are
 * being prepared: no fake comments and no local-only comments presented
 * as public.
 */
(function (global) {
  "use strict";

  var MAX_LENGTH = 500;
  var MIN_LENGTH = 2;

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

  function validateComment(raw) {
    var body = String(raw || "").trim();
    if (body.length < MIN_LENGTH) return "اكتب تعليقاً من حرفين على الأقل.";
    if (body.length > MAX_LENGTH) {
      return "التعليق طويل؛ الحد الأقصى " + MAX_LENGTH + " حرف.";
    }
    return "";
  }

  /* Who may write: service configured + signed in (live session) + the
     visitor pressed the heart on this landmark, as the owner asked. */
  function canComment(state, nowMs) {
    state = state || {};
    if (!state.configured) return { ok: false, reason: "unconfigured" };
    var session = state.session;
    if (!session || !session.access_token || !session.user) {
      return { ok: false, reason: "signed-out" };
    }
    if (session.expires_at && session.expires_at <= (nowMs || Date.now())) {
      return { ok: false, reason: "expired" };
    }
    if (!state.favorite) return { ok: false, reason: "not-favorite" };
    return { ok: true, reason: "" };
  }

  function listUrl(config, placeId) {
    return baseUrl(config) + "/rest/v1/comments" +
      "?place_id=eq." + encodeURIComponent(placeId) +
      "&select=id,place_id,user_id,display_name,body,rating,created_at" +
      "&order=created_at.desc&limit=100";
  }

  function insertUrl(config) {
    return baseUrl(config) + "/rest/v1/comments";
  }

  function deleteUrl(config, commentId) {
    return baseUrl(config) + "/rest/v1/comments?id=eq." +
      encodeURIComponent(commentId);
  }

  function commentPayload(placeId, session, rawBody, rating) {
    var user = (session && session.user) || {};
    return {
      place_id: placeId,
      user_id: user.id || "",
      display_name: user.name || user.email || "زائر",
      body: String(rawBody || "").trim(),
      rating: Math.max(1, Math.min(5, parseInt(rating, 10) || 5))
    };
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function formatDate(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    try {
      return d.toLocaleDateString("ar", {
        year: "numeric", month: "long", day: "numeric"
      });
    } catch (err) {
      return d.toISOString().slice(0, 10);
    }
  }

  /* ---------- Supabase REST client ---------- */

  function createClient(config, fetchImpl) {
    var doFetch = fetchImpl || global.fetch;
    var anonKey = String(config.SUPABASE_ANON_KEY || "").trim();

    function headers(session, extra) {
      /* Publishable keys (sb_publishable_...) go in apikey only; they
         are not JWTs. Authorization carries the signed-in user's JWT
         when present, and is omitted for anonymous reads. */
      var h = {
        "apikey": anonKey,
        "Content-Type": "application/json"
      };
      if (session && session.access_token) {
        h["Authorization"] = "Bearer " + session.access_token;
      }
      if (extra) {
        Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
      }
      return h;
    }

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

    return {
      list: function (placeId, session) {
        return request(listUrl(config, placeId), {
          method: "GET",
          headers: headers(session)
        });
      },
      add: function (placeId, session, rawBody, rating) {
        return request(insertUrl(config), {
          method: "POST",
          headers: headers(session, { "Prefer": "return=representation" }),
          body: JSON.stringify(commentPayload(placeId, session, rawBody, rating))
        });
      },
      remove: function (commentId, session) {
        return request(deleteUrl(config, commentId), {
          method: "DELETE",
          headers: headers(session)
        });
      }
    };
  }

  var api = {
    MAX_LENGTH: MAX_LENGTH,
    MIN_LENGTH: MIN_LENGTH,
    isConfigured: isConfigured,
    validateComment: validateComment,
    canComment: canComment,
    listUrl: listUrl,
    insertUrl: insertUrl,
    deleteUrl: deleteUrl,
    commentPayload: commentPayload,
    escapeHtml: escapeHtml,
    formatDate: formatDate,
    createClient: createClient
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  global.YemenComments = api;

  /* ---------- Browser UI ---------- */

  if (typeof document === "undefined" || !document.getElementById) return;

  function currentSession() {
    if (global.YemenAuth && global.YemenAuth.loadSession) {
      return global.YemenAuth.loadSession(global.localStorage);
    }
    return null;
  }

  var REASON_TEXT = {
    "signed-out": "سجّل دخولك من الأعلى لتكتب تعليقاً باسمك.",
    "expired": "انتهت جلستك؛ سجّل دخولك من جديد لتكتب تعليقاً.",
    "not-favorite": "اضغط القلب ♥ على هذا المكان أولاً، ثم اكتب تعليقك."
  };

  /* Mount the comments section for one place into `container`.
     options.isFavorite: () => boolean, re-read on every render/submit so
     pressing the heart immediately unlocks the form. */
  api.mount = function (container, place, options) {
    if (!container || !place) return;
    options = options || {};
    var config = global.YEMEN_AUTH_CONFIG || {};
    var configured = isConfigured(config);
    var client = configured ? createClient(config) : null;
    var comments = null; /* null = not loaded yet */
    var loadError = "";
    var busy = false;
    var selectedRating = 0;

    function starsHtml(rating) {
      var r = Math.max(0, Math.min(5, parseInt(rating, 10) || 0));
      var out = '<span class="comment-stars" aria-label="تقييم ' + r + ' من 5">';
      for (var i = 1; i <= 5; i++) {
        out += '<span class="' + (i <= r ? "star on" : "star") + '">★</span>';
      }
      return out + "</span>";
    }

    function gate() {
      return canComment({
        configured: configured,
        session: currentSession(),
        favorite: options.isFavorite ? Boolean(options.isFavorite()) : false
      });
    }

    function listHtml() {
      if (!configured) {
        return '<p class="comments-note">التعليقات قيد التجهيز، وستظهر هنا ' +
          "تعليقات الزوار الذين شاهدوا هذا المكان عند تفعيل خدمة الدخول.</p>";
      }
      if (loadError) return '<p class="comments-note">' + escapeHtml(loadError) + "</p>";
      if (comments === null) return '<p class="comments-note">جارٍ تحميل التعليقات…</p>';
      if (!comments.length) {
        return '<p class="comments-note">لا تعليقات بعد. كن أول من يشارك ' +
          "انطباعه عن هذا المكان.</p>";
      }
      var session = currentSession();
      var myId = session && session.user ? session.user.id : "";
      var rated = comments.filter(function (c) { return c.rating; });
      var avg = rated.length
        ? rated.reduce(function (a, c) { return a + c.rating; }, 0) / rated.length
        : 0;
      var avgHtml = rated.length
        ? '<p class="comments-average">متوسط التقييم ' +
          starsHtml(Math.round(avg)) + " " + avg.toFixed(1) +
          " من 5 (" + rated.length + " تقييم)</p>"
        : "";
      return avgHtml + '<ul class="comments-list">' + comments.map(function (c) {
        var mine = myId && c.user_id === myId;
        return '<li class="comment">' +
          '<div class="comment-head"><span class="comment-name">' +
            escapeHtml(c.display_name || "زائر") + "</span>" +
            '<span class="comment-date">' + escapeHtml(formatDate(c.created_at)) + "</span>" +
            (mine
              ? '<button type="button" class="comment-delete" data-delete="' +
                escapeHtml(c.id) + '">حذف</button>'
              : "") +
          "</div>" +
          starsHtml(c.rating) +
          '<p class="comment-body">' + escapeHtml(c.body) + "</p>" +
        "</li>";
      }).join("") + "</ul>";
    }

    function formHtml() {
      if (!configured) return "";
      var g = gate();
      if (!g.ok) {
        return '<p class="comments-note">' + escapeHtml(REASON_TEXT[g.reason] || "") + "</p>";
      }
      var session = currentSession();
      var name = (session.user && (session.user.name || session.user.email)) || "";
      return '<form class="comment-form" id="commentForm">' +
        '<label class="comment-form-label" for="commentBody">تعليقك باسم ' +
          escapeHtml(name) + "</label>" +
        '<div class="rating-row"><span>تقييمك:</span>' +
        '<span class="rating-stars" id="ratingStars">' +
        [1, 2, 3, 4, 5].map(function (n) {
          return '<button type="button" class="rating-star" data-rating="' + n +
            '" aria-label="' + n + ' نجوم">★</button>';
        }).join("") + "</span></div>" +
        '<textarea id="commentBody" rows="3" maxlength="' + MAX_LENGTH + '" ' +
          'placeholder="شارك انطباعك عن هذا المكان…"></textarea>' +
        '<div class="comment-form-row">' +
          '<span class="comment-status" id="commentStatus" role="status"></span>' +
          '<button type="submit" class="btn small" id="commentSubmit">نشر التعليق</button>' +
        "</div></form>";
    }

    function render() {
      container.innerHTML =
        '<section class="detail-section comments-section">' +
          '<h3><span class="detail-section-icon">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5z"/></svg>' +
          "</span>تعليقات الزوار</h3>" +
          formHtml() +
          '<div id="commentsList">' + listHtml() + "</div>" +
        "</section>";
      wire();
    }

    function setStatus(text) {
      var el = container.querySelector("#commentStatus");
      if (el) el.textContent = text || "";
    }

    function wire() {
      container.querySelectorAll(".rating-star").forEach(function (btn) {
        btn.addEventListener("click", function () {
          selectedRating = parseInt(btn.dataset.rating, 10) || 0;
          container.querySelectorAll(".rating-star").forEach(function (b) {
            b.classList.toggle("on",
              parseInt(b.dataset.rating, 10) <= selectedRating);
          });
        });
      });
      var form = container.querySelector("#commentForm");
      if (form) {
        form.addEventListener("submit", function (event) {
          event.preventDefault();
          if (busy) return;
          var textarea = container.querySelector("#commentBody");
          var body = textarea ? textarea.value : "";
          if (!selectedRating) {
            setStatus("اختر تقييمك بالنجوم أولاً.");
            return;
          }
          var problem = validateComment(body);
          if (problem) { setStatus(problem); return; }
          var g = gate();
          if (!g.ok) { render(); return; }
          busy = true;
          var submit = container.querySelector("#commentSubmit");
          if (submit) submit.disabled = true;
          setStatus("جارٍ النشر…");
          client.add(place.id, currentSession(), body, selectedRating).then(function (rows) {
            busy = false;
            var added = Array.isArray(rows) ? rows[0] : rows;
            if (added) {
              comments = [added].concat(comments || []);
            }
            render();
          }).catch(function () {
            busy = false;
            if (submit) submit.disabled = false;
            setStatus("تعذر نشر التعليق. تحقق من اتصالك وحاول مرة أخرى.");
          });
        });
      }
      container.querySelectorAll("[data-delete]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          if (busy) return;
          busy = true;
          client.remove(btn.dataset.delete, currentSession()).then(function () {
            busy = false;
            comments = (comments || []).filter(function (c) {
              return String(c.id) !== String(btn.dataset.delete);
            });
            render();
          }).catch(function () {
            busy = false;
            loadError = "تعذر حذف التعليق. حاول مرة أخرى.";
            render();
          });
        });
      });
    }

    render();
    if (configured) {
      client.list(place.id, currentSession()).then(function (rows) {
        comments = Array.isArray(rows) ? rows : [];
        render();
      }).catch(function () {
        loadError = "تعذر تحميل التعليقات الآن. حاول لاحقاً.";
        render();
      });
    }

    /* Let the detail page re-render after the heart is pressed. */
    return { refresh: render };
  };
})(typeof window !== "undefined" ? window : globalThis);
