/**
 * Registers the service worker that keeps the page's files, in a build only: under Vite's dev server, the page's files
 * are its modules, which change at each save.
 */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  // After the page's own loads, which the first visit must not wait behind.
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch((error: unknown) => {
      console.warn("Service worker non enregistré : la page ne marchera pas hors ligne", error);
    });
  });
}
