/** What the build tells the service worker: its version, and the paths of the page's files, which it keeps. */
export type PageBuild = { version: string; files: readonly string[] };

type OfflineCacheOptions = {
  caches: CacheStorage;
  fetch: (request: Request) => Promise<Response>;
  /** The origin of the page: a request elsewhere is never answered. */
  origin: string;
  /** How long a page waits for the server before it is served from the cache, in ms. */
  timeout?: number;
};

/** The names of the caches of every version start with it: an older one is deleted once a newer version runs. */
const PREFIX = "arc-page-";

/** The page every navigation gets: the router reads the path. */
const INDEX = "/index.html";

/**
 * The page's files, kept in the cache of the build, so that the page loads when the server is slow or cannot be reached.
 * The api is never cached: the profiles stay the server's.
 */
export class OfflineCache {
  readonly #build: PageBuild;
  readonly #caches: CacheStorage;
  readonly #fetch: (request: Request) => Promise<Response>;
  readonly #origin: string;
  readonly #timeout: number;

  constructor(build: PageBuild, { caches, fetch, origin, timeout = 3000 }: OfflineCacheOptions) {
    this.#build = build;
    this.#caches = caches;
    this.#fetch = fetch;
    this.#origin = origin;
    this.#timeout = timeout;
  }

  /** The name of the cache of this build. */
  get name(): string {
    return PREFIX + this.#build.version;
  }

  /** Keeps every file of the build. One that fails fails the install: the browser tries again later. */
  async install() {
    const cache = await this.#caches.open(this.name);
    await cache.addAll([...this.#build.files]);
  }

  /** Deletes the caches of the other versions. */
  async activate() {
    const names = await this.#caches.keys();
    await Promise.all(
      names.filter((name) => name.startsWith(PREFIX) && name !== this.name).map((name) => this.#caches.delete(name)),
    );
  }

  /** The answer to `request`, or null when the browser fetches it as if there were no service worker. */
  respond(request: Request): Promise<Response> | null {
    if (request.method !== "GET") return null;
    const url = new URL(request.url);
    if (url.origin !== this.#origin || url.pathname === "/api" || url.pathname.startsWith("/api/")) return null;
    return request.mode === "navigate" ? this.#page(request) : this.#file(request);
  }

  /**
   * A page, from the server while it answers in time, so that a new version shows at once. Else the kept page: when the
   * server is slow, cannot be reached, or fails, as a proxy does with a 502 while the server is down.
   */
  async #page(request: Request): Promise<Response> {
    const network = this.#fetch(request);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("the server is slow")), this.#timeout);
    });
    try {
      const response = await Promise.race([network, late]);
      if (response.status < 500) return response;
    } catch {
      // Served from the cache below.
    } finally {
      clearTimeout(timer);
    }
    const kept = await this.#caches.match(INDEX, { cacheName: this.name });
    if (kept) return kept;
    // Nothing kept: the server's answer after all, or its error.
    return network;
  }

  /**
   * A file: from the cache of the build when it holds it, else from that of another version, else from the server. A
   * newer version installs its cache while the pages of this one stay open: a page the server sent since, of the newer
   * version, finds its files there when the server is gone.
   */
  async #file(request: Request): Promise<Response> {
    const own = await this.#caches.match(request, { cacheName: this.name });
    if (own) return own;
    const others = (await this.#caches.keys()).filter((name) => name.startsWith(PREFIX) && name !== this.name);
    for (const cacheName of others) {
      const kept = await this.#caches.match(request, { cacheName });
      if (kept) return kept;
    }
    return this.#fetch(request);
  }
}
