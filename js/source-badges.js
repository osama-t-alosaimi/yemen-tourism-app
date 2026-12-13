/* Yemen Tourism App — trusted-source badges.
 *
 * Sources sit at the very end of a landmark/governorate page as small
 * elegant badges naming the trusted body (UNESCO, الجهاز المركزي
 * للإحصاء, OCHA, …) under «مستخلص وموثق من جهات موثوقة». Each badge is
 * a link to the source; long link lists never interrupt the content.
 */
(function (global) {
  "use strict";

  var DOMAIN_LABELS = [
    [/unesco\.org$/, "UNESCO"],
    [/cso-yemen|cso\.gov\.ye|yemencso/, "الجهاز المركزي للإحصاء"],
    [/ocha|reliefweb\.int$/, "OCHA"],
    [/yemen-nic|yemennic|nic\.gov\.ye/, "المركز الوطني للمعلومات"],
    [/wikipedia\.org$/, "ويكيبيديا"],
    [/wikimedia\.org$/, "Wikimedia Commons"],
    [/britannica\.com$/, "Britannica"],
    [/archnet\.org$/, "ArchNet"],
    [/althawrah\.ye$/, "صحيفة الثورة"],
    [/yementimes\.com$/, "Yemen Times"],
    [/alkhaleej\.ae$/, "صحيفة الخليج"],
    [/historytoday\.com$/, "History Today"],
    [/smithsonianmag\.com$/, "Smithsonian"],
    [/mapcarta\.com$/, "Mapcarta"],
    [/geonames\.org$/, "GeoNames"],
    [/yementourism\.org$/, "مجلس الترويج السياحي"],
    [/who\.int$/, "WHO"],
    [/worldbank\.org$/, "البنك الدولي"],
    [/undp\.org$/, "UNDP"],
    [/fao\.org$/, "FAO"]
  ];

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function hostOf(url) {
    var match = String(url || "").match(/^https?:\/\/([^\/:?#]+)/i);
    return match ? match[1].toLowerCase().replace(/^www\./, "") : "";
  }

  /* Short trusted-body name for a source: known domains map to the
     organisation; otherwise the first title segment, trimmed. */
  function sourceLabel(source) {
    source = source || {};
    var host = hostOf(source.url);
    for (var i = 0; i < DOMAIN_LABELS.length; i++) {
      if (DOMAIN_LABELS[i][0].test(host)) return DOMAIN_LABELS[i][1];
    }
    var title = String(source.title || "").trim();
    var head = title.split(/[–—|:-]/)[0].trim();
    if (head && head.length <= 42) return head;
    return host || "مصدر موثق";
  }

  /* One compact bottom section only: at most four famous trusted
     bodies, best first, one badge per body. */
  var RANK = ["UNESCO", "Britannica", "Smithsonian", "ArchNet", "OCHA",
    "الجهاز المركزي للإحصاء", "المركز الوطني للمعلومات", "البنك الدولي",
    "UNDP", "FAO", "WHO", "مجلس الترويج السياحي", "History Today",
    "Wikimedia Commons", "ويكيبيديا"];
  function badgeItems(sources) {
    var byLabel = {};
    (sources || []).forEach(function (src) {
      if (!src || !src.url) return;
      var label = sourceLabel(src);
      if (!byLabel[label]) {
        byLabel[label] = { label: label, url: src.url, title: src.title || label };
      }
    });
    return Object.keys(byLabel).map(function (k) { return byLabel[k]; })
      .sort(function (a, b) {
        var ra = RANK.indexOf(a.label), rb = RANK.indexOf(b.label);
        return (ra < 0 ? 99 : ra) - (rb < 0 ? 99 : rb);
      }).slice(0, 4);
  }

  /* Full end-of-page block: content sources + photo credits as badges. */
  function badgesHtml(sources, imageCredits) {
    var items = badgeItems(sources);
    var credits = (imageCredits || []).filter(function (c) {
      return c && (c.pageUrl || c.author || c.license);
    });
    if (!items.length && !credits.length) return "";
    var html = '<section class="sources-badges" aria-label="المصادر الموثوقة">' +
      '<p class="sources-badges-title">مستخلص وموثق من جهات موثوقة</p>';
    if (items.length) {
      html += '<div class="badges-row">' + items.map(function (item) {
        return '<a class="source-badge" href="' + escapeHtml(item.url) +
          '" target="_blank" rel="noopener" title="' + escapeHtml(item.title) + '">' +
          '<span class="source-badge-check" aria-hidden="true">✓</span>' +
          escapeHtml(item.label) + "</a>";
      }).join("") + "</div>";
    }
    if (credits.length) {
      /* Aggregate identical author+license credits into one small badge;
         full file titles stay in the badge tooltip/link only. */
      var seenCredit = {};
      credits = credits.filter(function (c) {
        var key = (c.author || "") + "|" + (c.license || "");
        if (seenCredit[key]) return false;
        seenCredit[key] = true;
        return true;
      });
      html += '<p class="sources-photo-line">الصور: ' + credits.map(function (c) {
          var label = (c.author || "Wikimedia Commons") +
            (c.license ? " · " + c.license : "");
          /* Photographer accounts open the photographer's own profile. */
          var handle = /@([A-Za-z0-9._]+)/.exec(c.author || "");
          var href = handle
            ? "https://www.instagram.com/" + handle[1] + "/"
            : c.pageUrl;
          return href
            ? '<a href="' + escapeHtml(href) + '" target="_blank" rel="noopener" title="' +
              escapeHtml(c.title || label) + '">' + escapeHtml(label) + "</a>"
            : escapeHtml(label);
        }).join("، ") + "</p>";
    }
    return html + "</section>";
  }

  var api = {
    escapeHtml: escapeHtml,
    hostOf: hostOf,
    sourceLabel: sourceLabel,
    badgeItems: badgeItems,
    badgesHtml: badgesHtml
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  global.YemenSources = api;
})(typeof window !== "undefined" ? window : globalThis);
