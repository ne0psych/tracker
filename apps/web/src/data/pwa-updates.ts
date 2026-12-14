/** Check for a fresh app shell on launch and reload once when a new worker takes control. */
export function initPwaUpdates(): void {
  if (!("serviceWorker" in navigator)) return;

  let reloadingForUpdate = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloadingForUpdate) return;
    reloadingForUpdate = true;
    window.location.reload();
  }, { once: true });

  window.addEventListener("load", () => {
    void navigator.serviceWorker.getRegistration()
      .then((registration) => registration?.update())
      .catch(() => {});
  }, { once: true });
}
