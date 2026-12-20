// The debug server's api, a middleware that the debug server mounts, and Vite's dev and preview servers too. Node only:
// run by Node as it is, its types stripped, so it imports nothing but Node's modules.
import { appendFile, mkdir, stat } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { dirname } from "node:path";

export type DebugApiOptions = {
  /** The file the page's Bluetooth trace is appended to; no trace is kept without it. */
  traceFile?: string | undefined;
  /** The folder the page is served from, which the api is under: `/` unless given. */
  base?: string;
};

/** The most a trace file grows to: past it, the server takes no more, so that the route cannot fill the disk. */
export const TRACE_MAX_BYTES = 64 << 20;

/** The most one request's body holds: the page sends a part every 300 ms, a few KB. */
export const BODY_MAX_BYTES = 1 << 20;

type Next = (error?: unknown) => void;

/**
 * `GET <base>api/health`, which says whether the server keeps a trace, and, with a trace file, `POST
 * <base>api/debug/trace`, which appends the lines the page sent to it. Any other path under `<base>api/` is a 404; any
 * other path goes to `next`.
 */
export function debugApi({ traceFile, base = "/" }: DebugApiOptions) {
  const api = `${base}api/`;
  // One append at a time, so that the parts reach the file in the order they came.
  let appending: Promise<unknown> = Promise.resolve();

  return (request: IncomingMessage, response: ServerResponse, next: Next) => {
    const path = (request.url ?? "/").split("?")[0] ?? "/";
    if (path !== api.slice(0, -1) && !path.startsWith(api)) return next();
    const route = path.slice(api.length);

    if (route === "health" && (request.method === "GET" || request.method === "HEAD")) {
      return json(response, 200, { trace: traceFile !== undefined });
    }
    if (route === "debug/trace" && traceFile !== undefined && request.method === "POST") {
      void readBody(request).then(
        (body) => {
          const appended = appending.then(() => appendTrace(traceFile, body));
          appending = appended.catch(() => undefined);
          return appended.then((status) => end(response, status));
        },
        (error: unknown) => end(response, error instanceof BodyTooLarge ? 413 : 400),
      );
      return;
    }
    return json(response, 404, { title: "Not Found" });
  };
}

/** Appends `body` to `file`, its folder created if need be: the status to answer. */
async function appendTrace(file: string, body: Buffer): Promise<number> {
  const size = await stat(file).then(
    (meta) => meta.size,
    () => 0,
  );
  if (size + body.length > TRACE_MAX_BYTES) return 507;
  try {
    await mkdir(dirname(file), { recursive: true });
    await appendFile(file, body);
    return 204;
  } catch (error) {
    console.warn(`trace not written to ${file}:`, error);
    return 500;
  }
}

class BodyTooLarge extends Error {}

function readBody(request: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let length = 0;
    request.on("data", (chunk: Buffer) => {
      length += chunk.length;
      if (length > BODY_MAX_BYTES) {
        // The rest is read and dropped, so that the answer reaches the page.
        request.removeAllListeners("data");
        request.resume();
        reject(new BodyTooLarge());
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
}

function json(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  response.end(JSON.stringify(body));
}

function end(response: ServerResponse, status: number) {
  response.writeHead(status, { "cache-control": "no-store" });
  response.end();
}
