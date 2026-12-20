// @vitest-environment node
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BODY_MAX_BYTES, TRACE_MAX_BYTES } from "./debug-api.ts";
import { createDebugServer, pathSegments } from "./debug-server.ts";

let dir: string;
let close: () => Promise<void>;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "arc-debug-"));
  await mkdir(join(dir, "dist", "assets"), { recursive: true });
  await writeFile(join(dir, "dist", "index.html"), "<html>page</html>");
  await writeFile(join(dir, "dist", "sw.js"), "// sw");
  await writeFile(join(dir, "dist", "assets", "index-abc1.js"), "// app");
  await writeFile(join(dir, "dist", ".secret"), "hidden");
});

afterEach(async () => {
  await close?.();
  await rm(dir, { recursive: true, force: true });
});

/** The server on a free port, on the page of `dir`: its url. */
async function start(traceFile?: string): Promise<string> {
  const server = createDebugServer({ pageDir: join(dir, "dist"), traceFile });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  close = () => new Promise((done) => server.close(() => done()));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

describe("the page", () => {
  it("serves its files, the hashed ones kept a year, the others asked for again", async () => {
    const url = await start();

    const app = await fetch(`${url}/assets/index-abc1.js`);
    expect(await app.text()).toBe("// app");
    expect(app.headers.get("content-type")).toContain("text/javascript");
    expect(app.headers.get("cache-control")).toContain("immutable");

    const sw = await fetch(`${url}/sw.js`);
    expect(sw.headers.get("cache-control")).toBe("no-cache");
  });

  it("answers a route of the page with index.html, and a missing file with a 404", async () => {
    const url = await start();

    expect(await (await fetch(`${url}/course`)).text()).toBe("<html>page</html>");
    expect(await (await fetch(`${url}/`)).text()).toBe("<html>page</html>");
    expect((await fetch(`${url}/assets/gone-1.js`)).status).toBe(404);
  });

  it("serves no hidden file, and nothing out of its folder", async () => {
    const url = await start();

    expect((await fetch(`${url}/.secret`)).status).toBe(404);
    expect((await fetch(`${url}/..%2f..%2fetc%2fhosts`)).status).toBe(404);
    // The url's own `..` stay in the page's folder.
    expect(pathSegments("/../x")).toEqual(["x"]);
    expect(pathSegments("/a/%2e%2e/b")).toEqual(["b"]);
    expect(pathSegments("/..%2f..%2fetc")).toBeNull();
    expect(pathSegments("/a%5c..%5cb")).toBeNull();
    expect(pathSegments("/.well-known/assetlinks.json")).toEqual([".well-known", "assetlinks.json"]);
  });
});

describe("the debug api", () => {
  it("says whether it keeps a trace", async () => {
    const url = await start();
    expect(await (await fetch(`${url}/api/health`)).json()).toEqual({ trace: false });
    expect((await fetch(`${url}/api/debug/trace`, { method: "POST", body: "x" })).status).toBe(404);
  });

  it("appends the parts of the trace in their order, its folder created", async () => {
    const trace = join(dir, "data", "trace.log");
    const url = await start(trace);

    expect(await (await fetch(`${url}/api/health`)).json()).toEqual({ trace: true });
    const posts = ["one\n", "two\n", "three\n"].map((body) =>
      fetch(`${url}/api/debug/trace`, { method: "POST", body }),
    );
    expect((await Promise.all(posts)).map((r) => r.status)).toEqual([204, 204, 204]);
    expect((await readFile(trace, "utf8")).split("\n").filter(Boolean).sort()).toEqual(["one", "three", "two"]);

    await fetch(`${url}/api/debug/trace`, { method: "POST", body: "four\n" });
    expect(await readFile(trace, "utf8")).toMatch(/four\n$/);
  });

  it("refuses a body too large, and a part past the size of the file", async () => {
    const trace = join(dir, "trace.log");
    const url = await start(trace);

    const big = await fetch(`${url}/api/debug/trace`, { method: "POST", body: "x".repeat(BODY_MAX_BYTES + 1) });
    expect(big.status).toBe(413);

    await writeFile(trace, Buffer.alloc(TRACE_MAX_BYTES));
    expect((await fetch(`${url}/api/debug/trace`, { method: "POST", body: "late\n" })).status).toBe(507);
  });

  it("answers another path of the api with a 404, never the page", async () => {
    const url = await start();
    expect((await fetch(`${url}/api/profiles`)).status).toBe(404);
  });
});
