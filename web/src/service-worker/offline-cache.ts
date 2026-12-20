/**
 * What the build tells the service worker: its version, the folder the page is served from (`/`, or `/arc-pro-tuner/` on
 * GitHub Pages), and the paths of the page's files, which it keeps.
 */
export type PageBuild = { version: string; base: string; files: readonly string[] };

type OfflineCacheOptions = {
  caches: CacheStorage;
  fetch: (request: Request) => Promise<Response>;
  /** The origin of the page: a request elsewhere is never answered. */
  origin: string;
  /** How long a page waits for the server before it is served from the cache, in ms. */
  timeout?: number;
};

/**
 * The names of the caches start with it, then the page's folder and a `#`, then the version: the caches of another
 * folder of the origin, another deployment, are never touched.
 */
const PREFIX = "arc-page-";

/** The names of the caches of the builds before the folder was in them, all of them served from `/`. */
const LEGACY = /^arc-page-[^/#]+$/;

/** The page every navigation gets, under the page's folder: the router reads the path. */
const INDEX = "index.html";

/**
 * When the cache of a version was installed, kept in it beside the files: the names of the versions are hashes, which
 * tell no order. A hidden path, under the page's folder, which the server never serves and the page never asks for.
 */
const INSTALLED = ".arc-installed";

/**
 * The page's files, kept in the cache of the build, so that the page loads when the server is slow or cannot be reached.
 * The debug server's api is never cached.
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
    return `${PREFIX}${this.#build.base}#${this.#build.version}`;
  }

  /** The caches of the other versions of this deployment, those of the same folder. */
  async #others(): Promise<string[]> {
    const own = `${PREFIX}${this.#build.base}#`;
    const legacy = this.#build.base === "/";
    return (await this.#caches.keys()).filter(
      (name) => name !== this.name && (name.startsWith(own) || (legacy && LEGACY.test(name))),
    );
  }

  /**
   * Keeps every file of the build, and first when it was installed. One file that fails fails the install: the browser
   * tries again later.
   */
  async install() {
    const cache = await this.#caches.open(this.name);
    await cache.put(this.#build.base + INSTALLED, new Response(String(Date.now())));
    await cache.addAll([...this.#build.files]);
  }

  /**
   * Deletes the caches of the versions installed before this one. A newer version may be installing its own meanwhile:
   * that one is kept, as it runs next.
   */
  async activate() {
    const installed = await this.#installed(this.name);
    const names = await this.#others();
    const older = await Promise.all(
      names.map(async (name) => {
        const other = await this.#installed(name);
        // No date: the cache of a version from before the dates.
        return other === null || installed === null || other < installed;
      }),
    );
    await Promise.all(names.filter((_, i) => older[i]).map((name) => this.#caches.delete(name)));
  }

  /** When the cache `name` was installed; null when it does not say. */
  async #installed(name: string): Promise<number | null> {
    const kept = await this.#caches.match(this.#build.base + INSTALLED, { cacheName: name });
    const time = kept ? Number(await kept.text()) : Number.NaN;
    return Number.isFinite(time) ? time : null;
  }

  /** The answer to `request`, or null when the browser fetches it as if there were no service worker. */
  respond(request: Request): Promise<Response> | null {
    if (request.method !== "GET") return null;
    const url = new URL(request.url);
    const api = `${this.#build.base}api`;
    if (url.origin !== this.#origin || url.pathname === api || url.pathname.startsWith(`${api}/`)) return null;
    return request.mode === "navigate" ? this.#page(request) : this.#file(request);
  }

  /**
   * A page, from the server while it answers it in time, so that a new version shows at once. Else the kept page: when
   * the server is slow, cannot be reached, or answers no page, as a proxy does while the server is down, with a 502, or
   * the 404 of a route it dropped. The debug server answers every path of a page with `index.html`; GitHub Pages answers
   * a path it has no file for with `404.html`, a copy of it, and a 404.
   */
  async #page(request: Request): Promise<Response> {
    const network = this.#fetch(request);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("the server is slow")), this.#timeout);
    });
    try {
      const response = await Promise.race([network, late]);
      if (response.ok || response.type === "opaqueredirect") return response;
    } catch {
      // Served from the cache below.
    } finally {
      clearTimeout(timer);
    }
    const kept = await this.#caches.match(this.#build.base + INDEX, { cacheName: this.name });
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
    for (const cacheName of await this.#others()) {
      const kept = await this.#caches.match(request, { cacheName });
      if (kept) return kept;
    }
    return this.#fetch(request);
  }
}
