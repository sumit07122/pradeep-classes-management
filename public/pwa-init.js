(function () {
  window.__deferredPWAInstallPrompt = null;
  window.__pwaInstalled = false;

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    window.__deferredPWAInstallPrompt = e;
    window.__pwaInstalled = false;
    try {
      localStorage.removeItem("pc_pwa_installed");
    } catch (err) {}
  });

  window.addEventListener("appinstalled", function () {
    window.__deferredPWAInstallPrompt = null;
    window.__pwaInstalled = true;
    try {
      localStorage.setItem("pc_pwa_installed", "true");
    } catch (err) {}
  });
})();
