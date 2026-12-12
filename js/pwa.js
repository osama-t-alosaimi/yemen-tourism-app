/* Yemen Tourism App — PWA install + service worker registration.
   Shared by index.html and admin.html. Paths are relative so everything
   works under the GitHub Pages subpath (/yemen-tourism-app/). */

(function () {
  "use strict";

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {
        /* Offline/install support is progressive enhancement only. */
      });
    });
  }

  const installBtn = document.getElementById("installBtn");
  const installHint = document.getElementById("installHint");
  if (!installBtn && !installHint) return;

  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;

  function hideInstallUi() {
    if (installBtn) installBtn.classList.add("hidden");
    if (installHint) installHint.classList.add("hidden");
  }

  /* Already running as an installed app: no install UI needed. */
  if (isStandalone) {
    hideInstallUi();
    return;
  }

  let deferredPrompt = null;

  window.addEventListener("beforeinstallprompt", (event) => {
    /* Keep the browser prompt for our own clear install button. */
    event.preventDefault();
    deferredPrompt = event;
    if (installBtn) installBtn.classList.remove("hidden");
    if (installHint) installHint.classList.add("hidden");
  });

  if (installBtn) {
    installBtn.addEventListener("click", async () => {
      if (!deferredPrompt) {
        /* No native prompt (yet): show the manual Chrome-menu guidance. */
        if (installHint) installHint.classList.remove("hidden");
        return;
      }
      deferredPrompt.prompt();
      try {
        const choice = await deferredPrompt.userChoice;
        if (choice && choice.outcome === "accepted") hideInstallUi();
      } catch (err) {
        /* User dismissed the prompt; the hint below still explains how. */
        if (installHint) installHint.classList.remove("hidden");
      }
      deferredPrompt = null;
      installBtn.classList.add("hidden");
    });
  }

  window.addEventListener("appinstalled", hideInstallUi);
})();
