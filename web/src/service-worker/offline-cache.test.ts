import { describe, expect, it } from "vitest";
import { pageBuild, served } from "#service-worker/build-plugin.ts";
import { OfflineCache } from "#service-worker/offline-cache.ts";

const ORIGIN = "https://arc.example.com";

/** A cache that keeps the body of each path, as text. */
class FakeCache {
  readonly files = new Map<string, string>();
  readonly #server: (request: Request) => Promise<Response>;

  constructor(server: (request: Request) => Promise<Response>) {
    this.#server = server;
  }

  async addAll(paths: string[]) {
    for (const path of paths) {
      const response = await this.#server(new Request(ORIGIN + path));
      if (!response.ok) throw new TypeError(`${path}: ${response.status}`);
      this.files.set(path, await response.text());
    }
  }

  async put(path: string, response: Response) {
    this.files.set(path, await response.text());
  }
}

class FakeCacheStorage {
  readonly caches = new Map<string, FakeCache>();
  readonly #server: (request: Request) => Promise<Response>;

  constructor(server: (request: Request) => Promise<Response>) {
    this.#server = server;
  }

  async open(name: string) {
    const cache = this.caches.get(name) ?? new FakeCache(this.#server);
    this.caches.set(name, cache);
    return cache;
  }

  async keys() {
    return [...this.caches.keys()];
  }

  async delete(name: string) {
    return this.caches.delete(name);
  }

  async match(request: RequestInfo, { cacheName }: MultiCacheQueryOptions = {}) {
    const path = typeof request === "string" ? request : new URL(request.url).pathname;
    const body = cacheName ? this.caches.get(cacheName)?.files.get(path) : undefined;
    return body === undefined ? undefined : new Response(body);
  }
}

type ServerMode = "up" | "down" | "slow" | "502" | "404";

function setup(files = ["/index.html", "/assets/index-abc1.js", "/manifest.webmanifest"], base = "/") {
  let mode: ServerMode = "up";
  let version = "v1";
  const requests: string[] = [];
  const server = async (request: Request): Promise<Response> => {
    const path = new URL(request.url).pathname;
    requests.push(path);
    if (mode === "down") throw new TypeError("Failed to fetch");
    if (mode === "502") return new Response("Bad Gateway", { status: 502 });
    if (mode === "404") return new Response("404 page not found", { status: 404 });
    if (mode === "slow") await new Promise((resolve) => setTimeout(resolve, 200));
    return new Response(`${path} ${version}`);
  };
  const caches = new FakeCacheStorage(server);
  const build = { version: "1", base, files };
  const cache = new OfflineCache(build, {
    caches: caches as unknown as CacheStorage,
    fetch: server,
    origin: ORIGIN,
    timeout: 50,
  });
  return {
    caches,
    cache,
    requests,
    server: (next: ServerMode) => void (mode = next),
    deploy: (next: string) => void (version = next),
  };
}

const page = (path: string) => {
  const request = new Request(ORIGIN + path);
  // `mode` cannot be set to "navigate" by a constructor: the browser alone makes such requests.
  Object.defineProperty(request, "mode", { value: "navigate" });
  return request;
};

const text = async (response: Promise<Response> | null) => (response ? (await response).text() : null);

describe("OfflineCache", () => {
  it("keeps the files of its build, and deletes the caches of the versions installed before", async () => {
    const { caches, cache } = setup();
    await caches.open("arc-page-undated");
    const older = await caches.open("arc-page-0");
    await older.put("/.arc-installed", new Response(String(Date.now() - 60_000)));
    await caches.open("other-app");
    await cache.install();
    // A newer version, installing while this one activates.
    const newer = await caches.open("arc-page-/#2");
    await newer.put("/.arc-installed", new Response(String(Date.now() + 60_000)));
    await cache.activate();

    expect([...caches.caches.keys()]).toEqual(["other-app", "arc-page-/#1", "arc-page-/#2"]);
    expect([...(caches.caches.get("arc-page-/#1")?.files.keys() ?? [])]).toEqual([
      "/.arc-installed",
      "/index.html",
      "/assets/index-abc1.js",
      "/manifest.webmanifest",
    ]);
  });

  it("serves a page from the server while it answers, from the cache when it does not", async () => {
    const { cache, server, deploy } = setup();
    await cache.install();
    deploy("v2");

    expect(await text(cache.respond(page("/course")))).toBe("/course v2");

    server("down");
    expect(await text(cache.respond(page("/course")))).toBe("/index.html v1");

    server("502");
    expect(await text(cache.respond(page("/")))).toBe("/index.html v1");

    // A proxy that dropped the route of the server while it is down.
    server("404");
    expect(await text(cache.respond(page("/")))).toBe("/index.html v1");

    server("slow");
    expect(await text(cache.respond(page("/")))).toBe("/index.html v1");
  });

  it("waits for the server when it has no page kept", async () => {
    const { cache, server } = setup();
    server("slow");
    expect(await text(cache.respond(page("/")))).toBe("/ v1");
  });

  it("serves the files of its build from the cache, any other from the server", async () => {
    const { cache, requests, server } = setup();
    await cache.install();
    requests.length = 0;
    server("down");

    expect(await text(cache.respond(new Request(`${ORIGIN}/assets/index-abc1.js`)))).toBe("/assets/index-abc1.js v1");
    expect(requests).toEqual([]);

    server("up");
    expect(await text(cache.respond(new Request(`${ORIGIN}/assets/new-def2.js`)))).toBe("/assets/new-def2.js v1");
  });

  it("serves a file of a newer version from its cache, installed while this one runs", async () => {
    const { caches, cache, server } = setup();
    await cache.install();
    const newer = await caches.open("arc-page-/#2");
    newer.files.set("/assets/course-new2.js", "course v2");
    server("down");

    expect(await text(cache.respond(new Request(`${ORIGIN}/assets/course-new2.js`)))).toBe("course v2");
    expect(await text(cache.respond(new Request(`${ORIGIN}/assets/index-abc1.js`)))).toBe("/assets/index-abc1.js v1");
  });

  it("leaves the api, other methods and other origins to the browser", () => {
    const { cache } = setup();
    expect(cache.respond(new Request(`${ORIGIN}/api/debug/trace`))).toBeNull();
    expect(cache.respond(new Request(`${ORIGIN}/api`))).toBeNull();
    expect(cache.respond(new Request(`${ORIGIN}/`, { method: "POST" }))).toBeNull();
    expect(cache.respond(new Request("https://fonts.example.com/font.woff2"))).toBeNull();
    expect(cache.respond(new Request(`${ORIGIN}/apiary.png`))).not.toBeNull();
  });

  it("leaves the caches of another folder of the origin, another deployment, alone", async () => {
    const root = setup();
    const other = await root.caches.open("arc-page-/arc-pro-tuner/#9");
    await other.put("/arc-pro-tuner/.arc-installed", new Response(String(Date.now() - 60_000)));
    await root.cache.install();
    await root.cache.activate();
    expect([...root.caches.caches.keys()]).toEqual(["arc-page-/arc-pro-tuner/#9", "arc-page-/#1"]);

    // A build of before the folders, served from `/`, is an older version of the root's only.
    const folder = setup(["/arc-pro-tuner/index.html"], "/arc-pro-tuner/");
    await folder.caches.open("arc-page-0123456789abcdef");
    await folder.cache.install();
    await folder.cache.activate();
    expect([...folder.caches.caches.keys()]).toEqual(["arc-page-0123456789abcdef", "arc-page-/arc-pro-tuner/#1"]);
  });

  it("keeps a page served from a folder, as on GitHub Pages, under that folder", async () => {
    const { caches, cache, server } = setup(["/arc-pro-tuner/index.html", "/arc-pro-tuner/assets/index-abc1.js"], "/arc-pro-tuner/");
    await cache.install();
    server("404");

    expect([...(caches.caches.get("arc-page-/arc-pro-tuner/#1")?.files.keys() ?? [])][0]).toBe(
      "/arc-pro-tuner/.arc-installed",
    );
    expect(await text(cache.respond(page("/arc-pro-tuner/course")))).toBe("/arc-pro-tuner/index.html v1");
    expect(cache.respond(new Request(`${ORIGIN}/arc-pro-tuner/api/health`))).toBeNull();
    expect(cache.respond(new Request(`${ORIGIN}/api/health`))).not.toBeNull();
  });
});

describe("pageBuild", () => {
  it("lists the files from the page's folder, and changes its version with any content", () => {
    const one = pageBuild(new Map([["index.html", "<html>"], ["assets/a-1.js", "a"]]));
    const two = pageBuild(new Map([["index.html", "<html>"], ["assets/a-1.js", "b"]]));

    expect(one.files).toEqual(["/assets/a-1.js", "/index.html"]);
    expect(one.version).not.toBe(two.version);
    expect(pageBuild(new Map([["assets/a-1.js", "a"], ["index.html", "<html>"]])).version).toBe(one.version);

    const pages = pageBuild(new Map([["index.html", "<html>"], ["assets/a-1.js", "a"]]), "/arc-pro-tuner/");
    expect(pages.files).toEqual(["/arc-pro-tuner/assets/a-1.js", "/arc-pro-tuner/index.html"]);
    expect(pages.version).not.toBe(one.version);
  });
});

describe("served", () => {
  it("leaves out the hidden files, which the server never serves", () => {
    expect(served("icon-192.png")).toBe(true);
    expect(served("assets/index-abc1.js")).toBe(true);
    expect(served(".DS_Store")).toBe(false);
    expect(served("icons/.DS_Store")).toBe(false);
    expect(served(".vite/manifest.json")).toBe(false);
    expect(served(".well-known/assetlinks.json")).toBe(true);
    expect(served("icons/.well-known/x")).toBe(false);
  });
});
