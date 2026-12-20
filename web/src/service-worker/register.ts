/**
 * Registers the service worker that keeps the page's files, in a build only: under Vite's dev server, the page's files
 * are its modules, which change at each save.
 */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  const register = () =>
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch((error: unknown) => {
      console.warn("Service worker not registered: the page will not work offline", error);
    });
  // After the page's own loads, which the first visit must not wait behind; now if they are already done.
  if (document.readyState === "complete") void register();
  else window.addEventListener("load", () => void register(), { once: true });
}
