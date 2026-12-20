// The debug server: the built page, and the debug api beside it. Node only: run by Node as it is, its types stripped,
// so it imports nothing but Node's modules and its own.
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { extname, join } from "node:path";
import { debugApi } from "./debug-api.ts";

export type DebugServerOptions = {
  /** The folder of the built page, `dist/`. */
  pageDir: string;
  /** The file the page's Bluetooth trace is appended to; no trace is kept without it. */
  traceFile?: string | undefined;
};

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json",
};

/** The files Vite names after their hash: they never change, and are kept a year. Any other is asked for again. */
const HASHED = "/assets/";

/**
 * The page of `pageDir` and the debug api. A path with no file is a route of the page, answered with `index.html`,
 * unless it names a file (it has an extension): a 404 then. Hidden files are never served.
 */
export function createDebugServer({ pageDir, traceFile }: DebugServerOptions): Server {
  const api = debugApi({ traceFile });
  return createServer((request, response) => {
    api(request, response, () => void servePage(pageDir, request, response));
  });
}

async function servePage(pageDir: string, request: IncomingMessage, response: ServerResponse) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { allow: "GET, HEAD" });
    response.end();
    return;
  }
  const segments = pathSegments(request.url ?? "/");
  if (segments === null) return notFound(response);

  const path = `/${segments.join("/")}`;
  const file = await fileAt(join(pageDir, ...segments));
  if (file) return sendFile(request, response, file, path.startsWith(HASHED));
  if (extname(path) !== "") return notFound(response);
  const index = await fileAt(join(pageDir, "index.html"));
  return index ? sendFile(request, response, index, false) : notFound(response);
}

/**
 * The segments of the path of `url`, or null when it is no path the server serves: one that climbs out of the page's
 * folder, or a hidden file, a segment that begins with a `.`, but a first `.well-known`.
 */
export function pathSegments(url: string): string[] | null {
  let path: string;
  try {
    path = decodeURIComponent(new URL(url, "http://page").pathname);
  } catch {
    return null;
  }
  const segments = path.split("/").filter((segment) => segment !== "");
  const allowed = segments.every(
    (segment, i) =>
      !segment.includes("\\") && !segment.includes("\0") && (!segment.startsWith(".") || (i === 0 && segment === ".well-known")),
  );
  return allowed ? segments : null;
}

async function fileAt(path: string): Promise<{ path: string; size: number } | null> {
  const meta = await stat(path).catch(() => null);
  return meta?.isFile() ? { path, size: meta.size } : null;
}

function sendFile(
  request: IncomingMessage,
  response: ServerResponse,
  file: { path: string; size: number },
  hashed: boolean,
) {
  response.writeHead(200, {
    "content-type": TYPES[extname(file.path)] ?? "application/octet-stream",
    "content-length": file.size,
    "cache-control": hashed ? "public, max-age=31536000, immutable" : "no-cache",
  });
  if (request.method === "HEAD") {
    response.end();
    return;
  }
  createReadStream(file.path)
    .on("error", () => response.destroy())
    .pipe(response);
}

function notFound(response: ServerResponse) {
  response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
  response.end("Not Found");
}
