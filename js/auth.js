/* Yemen Tourism App — user sign-in.
 *
 * Email one-time codes through Supabase Auth REST directly (fetch, no SDK):
 *   POST {SUPABASE_URL}/auth/v1/otp     { email, create_user, data }
 *   POST {SUPABASE_URL}/auth/v1/verify  { email, token, type: "email" }
 * The session plus the visitor's name/phone live in localStorage so the
 * name shows in the top bar on later visits. WhatsApp sign-in is shown as
 * a tab only: the service is not active yet and nothing is simulated.
 * When js/auth-config.js is still empty, the email tab says the service is
 * being prepared and sends nothing.
 */
(function (global) {
  "use strict";

  var SESSION_KEY = "yemenTourismAuthSession";
  var RESEND_SECONDS = 60;

  /* ---------- Pure helpers (also unit-tested under Node) ---------- */

  function normalizePhone(raw) {
    var value = String(raw || "").trim().replace(/[\s\-()]/g, "");
    if (value.indexOf("00") === 0) value = "+" + value.slice(2);
    return value;
  }

  function isValidName(raw) {
    return String(raw || "").trim().length >= 2;
  }

  function isValidEmail(raw) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(raw || "").trim());
  }

  /* Flexible international format: optional +, 7–15 digits. */
  function isValidPhone(raw) {
    return /^\+?[0-9]{7,15}$/.test(normalizePhone(raw));
  }

  function isValidOtp(raw) {
    return /^[0-9]{6}$/.test(String(raw || "").trim());
  }

  function validateSignInInput(input) {
    input = input || {};
    if (!isValidName(input.name)) return "أدخل اسمك (حرفان على الأقل).";
    if (!isValidPhone(input.phone)) {
      return "أدخل رقم جوال صحيحاً بصيغة دولية، مثل ‎+9677xxxxxxxx‎ أو ‎+9665xxxxxxxx‎.";
    }
    if (!isValidEmail(input.email)) return "أدخل بريداً إلكترونياً صحيحاً.";
    return "";
  }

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

  /* Map Supabase/GoTrue errors to clear Arabic messages. */
  function arabicError(err, fallback) {
    var msg = String((err && (err.msg || err.message || err.error_description || err.error)) || "")
      .toLowerCase();
    if (!msg) return fallback;
    if (msg.indexOf("rate limit") !== -1 || msg.indexOf("too many") !== -1 ||
        msg.indexOf("over_email_send_rate_limit") !== -1) {
      return "تم إرسال رموز كثيرة خلال وقت قصير. انتظر قليلاً ثم حاول مرة أخرى.";
    }
    if (msg.indexOf("expired") !== -1) {
      return "انتهت صلاحية الرمز. اطلب رمزاً جديداً.";
    }
    if (msg.indexOf("invalid") !== -1 || msg.indexOf("token") !== -1 ||
        msg.indexOf("otp") !== -1) {
      return "الرمز غير صحيح. تأكد من الأرقام الستة وحاول مرة أخرى.";
    }
    if (msg.indexOf("email") !== -1 && msg.indexOf("invalid") !== -1) {
      return "البريد الإلكتروني غير صحيح.";
    }
    if (msg.indexOf("signups not allowed") !== -1 || msg.indexOf("signup") !== -1) {
      return "إنشاء الحسابات غير مفعّل حالياً في خدمة الدخول.";
    }
    return fallback;
  }

  function sessionFromVerify(data, profile, nowMs) {
    if (!data || !data.access_token) return null;
    var user = data.user || {};
    var meta = user.user_metadata || {};
    var expiresAt = data.expires_at
      ? data.expires_at * 1000
      : (nowMs || Date.now()) + (Number(data.expires_in || 3600) * 1000);
    return {
      access_token: data.access_token,
      refresh_token: data.refresh_token || "",
      expires_at: expiresAt,
      user: {
        id: user.id || "",
        email: user.email || (profile && profile.email) || "",
        name: (profile && profile.name) || meta.name || meta.full_name || "",
        phone: (profile && profile.phone) || meta.phone || ""
      }
    };
  }

  function saveSession(storage, session) {
    storage.setItem(SESSION_KEY, JSON.stringify(session));
  }

  function loadSession(storage) {
    try {
      var raw = storage.getItem(SESSION_KEY);
      if (!raw) return null;
      var session = JSON.parse(raw);
      if (!session || !session.access_token || !session.user) return null;
      return session;
    } catch (err) {
      return null;
    }
  }

  function clearSession(storage) {
    storage.removeItem(SESSION_KEY);
  }

  function isSessionExpired(session, nowMs) {
    return !session || !session.expires_at || session.expires_at <= (nowMs || Date.now());
  }

  /* ---------- Supabase REST client ---------- */

  function createClient(config, fetchImpl) {
    var doFetch = fetchImpl || global.fetch;
    var root = baseUrl(config);
    var anonKey = String(config.SUPABASE_ANON_KEY || "").trim();

    function headers(extra) {
      var h = {
        "apikey": anonKey,
        "Content-Type": "application/json"
      };
      if (extra) {
        Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
      }
      return h;
    }

    function post(path, body, extraHeaders) {
      return doFetch(root + path, {
        method: "POST",
        headers: headers(extraHeaders),
        body: JSON.stringify(body || {})
      }).then(function (res) {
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
      /* Ask Supabase to email a 6-digit code; name/phone ride along as
         user metadata so they are stored on the account too. */
      sendEmailOtp: function (profile) {
        return post("/auth/v1/otp", {
          email: profile.email,
          create_user: true,
          data: { name: profile.name, phone: profile.phone }
        });
      },
      verifyEmailOtp: function (email, token) {
        return post("/auth/v1/verify", {
          email: email,
          token: token,
          type: "email"
        });
      },
      refreshSession: function (refreshToken) {
        return post("/auth/v1/token?grant_type=refresh_token", {
          refresh_token: refreshToken
        });
      },
      logout: function (accessToken) {
        return post("/auth/v1/logout", {}, {
          "Authorization": "Bearer " + accessToken
        });
      }
    };
  }

  var api = {
    SESSION_KEY: SESSION_KEY,
    RESEND_SECONDS: RESEND_SECONDS,
    normalizePhone: normalizePhone,
    isValidName: isValidName,
    isValidEmail: isValidEmail,
    isValidPhone: isValidPhone,
    isValidOtp: isValidOtp,
    validateSignInInput: validateSignInInput,
    isConfigured: isConfigured,
    arabicError: arabicError,
    sessionFromVerify: sessionFromVerify,
    saveSession: saveSession,
    loadSession: loadSession,
    clearSession: clearSession,
    isSessionExpired: isSessionExpired,
    createClient: createClient
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  global.YemenAuth = api;

  /* ---------- Browser UI (skipped under Node tests) ---------- */

  if (typeof document === "undefined" || !document.getElementById) return;

  function init() {
    var accountArea = document.getElementById("accountArea");
    var dialog = document.getElementById("authDialog");
    if (!accountArea || !dialog) return;

    var config = global.YEMEN_AUTH_CONFIG || {};
    var configured = isConfigured(config);
    var client = configured ? createClient(config) : null;
    var storage = global.localStorage;
    var session = loadSession(storage);

    var els = {
      loginBtn: document.getElementById("loginBtn"),
      userName: document.getElementById("userName"),
      logoutBtn: document.getElementById("logoutBtn"),
      closeBtn: document.getElementById("authCloseBtn"),
      tabEmail: document.getElementById("authTabEmail"),
      tabWhatsapp: document.getElementById("authTabWhatsapp"),
      panelEmail: document.getElementById("authPanelEmail"),
      panelWhatsapp: document.getElementById("authPanelWhatsapp"),
      notReady: document.getElementById("authNotReady"),
      name: document.getElementById("authName"),
      phone: document.getElementById("authPhone"),
      email: document.getElementById("authEmail"),
      sendBtn: document.getElementById("authSendBtn"),
      otpStep: document.getElementById("authOtpStep"),
      otp: document.getElementById("authOtp"),
      verifyBtn: document.getElementById("authVerifyBtn"),
      resendBtn: document.getElementById("authResendBtn"),
      status: document.getElementById("authStatus"),
      waName: document.getElementById("authWaName"),
      waPhone: document.getElementById("authWaPhone")
    };

    var pendingProfile = null;
    var sending = false;
    var verifying = false;
    var resendTimer = null;

    function setStatus(text, kind) {
      els.status.textContent = text || "";
      els.status.className = "auth-status" + (kind ? " " + kind : "");
    }

    function renderAccount() {
      var signedIn = Boolean(session && session.user);
      els.loginBtn.classList.toggle("hidden", signedIn);
      els.userName.classList.toggle("hidden", !signedIn);
      els.logoutBtn.classList.toggle("hidden", !signedIn);
      if (signedIn) {
        var display = localStorage.getItem("yt-display-name") ||
          session.user.name || session.user.email || "حسابي";
        els.userName.textContent = "🌿 مرحباً بك يا " + display + " في سياحة اليمن";
        els.userName.title = session.user.email || "";
      }
    }

    function selectTab(which) {
      var emailActive = which === "email";
      els.tabEmail.classList.toggle("active", emailActive);
      els.tabWhatsapp.classList.toggle("active", !emailActive);
      els.tabEmail.setAttribute("aria-selected", String(emailActive));
      els.tabWhatsapp.setAttribute("aria-selected", String(!emailActive));
      els.panelEmail.classList.toggle("hidden", !emailActive);
      els.panelWhatsapp.classList.toggle("hidden", emailActive);
      setStatus("");
    }

    function startResendCountdown() {
      var remaining = RESEND_SECONDS;
      els.resendBtn.disabled = true;
      els.resendBtn.textContent = "إعادة إرسال الرمز (" + remaining + ")";
      if (resendTimer) clearInterval(resendTimer);
      resendTimer = setInterval(function () {
        remaining -= 1;
        if (remaining <= 0) {
          clearInterval(resendTimer);
          resendTimer = null;
          els.resendBtn.disabled = false;
          els.resendBtn.textContent = "إعادة إرسال الرمز";
        } else {
          els.resendBtn.textContent = "إعادة إرسال الرمز (" + remaining + ")";
        }
      }, 1000);
    }

    function readProfile() {
      return {
        name: els.name.value.trim(),
        phone: normalizePhone(els.phone.value),
        email: els.email.value.trim().toLowerCase()
      };
    }

    function sendCode(isResend) {
      if (sending || verifying) return;
      if (!configured) {
        setStatus("خدمة الدخول قيد التجهيز، وستعمل قريباً.", "error");
        return;
      }
      var profile = isResend && pendingProfile ? pendingProfile : readProfile();
      var problem = validateSignInInput(profile);
      if (problem) {
        setStatus(problem, "error");
        return;
      }
      sending = true;
      els.sendBtn.disabled = true;
      els.resendBtn.disabled = true;
      els.sendBtn.textContent = "جارٍ إرسال الرمز…";
      setStatus("");
      client.sendEmailOtp(profile).then(function () {
        pendingProfile = profile;
        els.otpStep.classList.remove("hidden");
        els.otp.value = "";
        setStatus("أرسلنا رمزاً من 6 أرقام إلى بريدك " + profile.email +
          ". تحقق من صندوق الوارد والرسائل غير المرغوبة.", "ok");
        startResendCountdown();
        els.otp.focus();
      }).catch(function (err) {
        setStatus(arabicError(err,
          "تعذر إرسال الرمز. تحقق من اتصالك وحاول مرة أخرى."), "error");
        if (isResend) startResendCountdown();
      }).then(function () {
        sending = false;
        els.sendBtn.disabled = !configured;
        els.sendBtn.textContent = "إرسال رمز الدخول";
      });
    }

    function verifyCode() {
      if (verifying || sending) return;
      if (!pendingProfile) {
        var fieldEmail = els.email.value.trim();
        if (!fieldEmail) {
          setStatus("اطلب رمز الدخول أولاً.", "error");
          return;
        }
        pendingProfile = {
          name: els.name.value.trim(),
          phone: els.phone.value.trim(),
          email: fieldEmail
        };
      }
      var token = els.otp.value.trim();
      if (!isValidOtp(token)) {
        setStatus("أدخل رمز الدخول المكوّن من 6 أرقام.", "error");
        return;
      }
      verifying = true;
      els.verifyBtn.disabled = true;
      els.verifyBtn.textContent = "جارٍ التحقق…";
      setStatus("");
      client.verifyEmailOtp(pendingProfile.email, token).then(function (data) {
        var fresh = sessionFromVerify(data, pendingProfile);
        if (!fresh) throw { message: "invalid session" };
        session = fresh;
        saveSession(storage, session);
        renderAccount();
        setStatus("تم تسجيل الدخول، أهلاً " + (session.user.name || "") + " 👋", "ok");
        setTimeout(function () { dialog.close(); }, 700);
      }).catch(function (err) {
        setStatus(arabicError(err,
          "تعذر التحقق من الرمز. حاول مرة أخرى."), "error");
      }).then(function () {
        verifying = false;
        els.verifyBtn.disabled = false;
        els.verifyBtn.textContent = "تأكيد الدخول";
      });
    }

    function logout() {
      var current = session;
      session = null;
      clearSession(storage);
      renderAccount();
      if (configured && current && current.access_token) {
        /* Best effort: the local session is already gone either way. */
        client.logout(current.access_token).catch(function () {});
      }
    }

    /* Restore a saved session; refresh it quietly if it has expired. */
    if (session && isSessionExpired(session)) {
      if (configured && session.refresh_token) {
        var oldProfile = session.user;
        client.refreshSession(session.refresh_token).then(function (data) {
          var fresh = sessionFromVerify(data, oldProfile);
          if (fresh) {
            session = fresh;
            saveSession(storage, session);
          } else {
            session = null;
            clearSession(storage);
          }
          renderAccount();
        }).catch(function () {
          session = null;
          clearSession(storage);
          renderAccount();
        });
      } else {
        session = null;
        clearSession(storage);
      }
    }
    renderAccount();

    if (!configured) {
      els.notReady.classList.remove("hidden");
      els.sendBtn.disabled = true;
    }

    els.loginBtn.addEventListener("click", function () {
      selectTab("email");
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
      els.name.focus();
    });
    els.logoutBtn.addEventListener("click", logout);
    els.closeBtn.addEventListener("click", function () { dialog.close(); });
    dialog.addEventListener("click", function (event) {
      if (event.target === dialog) dialog.close();
    });
    els.tabEmail.addEventListener("click", function () { selectTab("email"); });
    els.tabWhatsapp.addEventListener("click", function () { selectTab("whatsapp"); });
    els.sendBtn.addEventListener("click", function () { sendCode(false); });
    els.resendBtn.addEventListener("click", function () { sendCode(true); });
    els.verifyBtn.addEventListener("click", verifyCode);
    els.otp.addEventListener("keydown", function (event) {
      if (event.key === "Enter") verifyCode();
    });
    [els.name, els.phone, els.email].forEach(function (input) {
      input.addEventListener("keydown", function (event) {
        if (event.key === "Enter") sendCode(false);
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})(typeof window !== "undefined" ? window : globalThis);
