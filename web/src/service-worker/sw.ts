// The service worker, built to `/sw.js` beside the page, and registered by `registerServiceWorker` in a build only.
import { OfflineCache, type PageBuild } from "#service-worker/offline-cache.ts";

/** Written into `sw.js` by the build: see `service-worker/build-plugin.ts`. */
declare const __PAGE_BUILD__: PageBuild;

// The few types of a service worker's scope it uses: the page's `dom` lib has none of them, and the `webworker` lib
// cannot sit beside it.
type ExtendableEvent = Event & { waitUntil(promise: Promise<unknown>): void };
type FetchEvent = ExtendableEvent & { readonly request: Request; respondWith(response: Promise<Response>): void };
type ServiceWorkerScope = {
  readonly location: Location;
  readonly caches: CacheStorage;
  fetch(request: Request): Promise<Response>;
  addEventListener(type: "install" | "activate", listener: (event: ExtendableEvent) => void): void;
  addEventListener(type: "fetch", listener: (event: FetchEvent) => void): void;
};

const scope = self as unknown as ServiceWorkerScope;

const cache = new OfflineCache(__PAGE_BUILD__, {
  caches: scope.caches,
  fetch: (request) => scope.fetch(request),
  origin: scope.location.origin,
});

// A new version waits for the pages of the old one to close, as their routes load files the old cache alone may still
// hold: no `skipWaiting`, no `clients.claim`. A page is fetched from the server first anyway, so it is up to date while
// the server answers.
scope.addEventListener("install", (event) => {
  event.waitUntil(cache.install());
});

scope.addEventListener("activate", (event) => {
  event.waitUntil(cache.activate());
});

scope.addEventListener("fetch", (event) => {
  const response = cache.respond(event.request);
  if (response) event.respondWith(response);
});
