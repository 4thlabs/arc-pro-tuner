import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import type { Plugin, ResolvedConfig } from "vite";
import type { PageBuild } from "#service-worker/offline-cache.ts";

/** The entry of the service worker in `build.rolldownOptions.input`. */
export const SERVICE_WORKER_ENTRY = "sw";

/** Where the service worker is served: in the page's folder, so that its scope is the whole page. */
export const SERVICE_WORKER_FILE = "sw.js";

/** The global `sw.ts` reads, which the build replaces with the build's `PageBuild`. */
const PLACEHOLDER = "__PAGE_BUILD__";

/**
 * Writes into `sw.js` the files of the build, those of `public/` with them, and a version that changes with any of their
 * contents: the browser installs the service worker again, and keeps the new files, each time the page changes.
 */
export function serviceWorkerBuild(): Plugin {
  let config: ResolvedConfig;
  return {
    name: "arc:service-worker",
    apply: "build",
    enforce: "post",
    configResolved(resolved) {
      config = resolved;
    },
    async generateBundle(_options, bundle) {
      const worker = bundle[SERVICE_WORKER_FILE];
      if (worker?.type !== "chunk") {
        this.error(`the build has no ${SERVICE_WORKER_FILE}: see build.rolldownOptions.input`);
      }
      if (!worker.code.includes(PLACEHOLDER)) this.error(`${SERVICE_WORKER_FILE} does not read ${PLACEHOLDER}`);

      const contents = new Map<string, string | Uint8Array>();
      for (const file of Object.values(bundle)) {
        // A hidden file is never served.
        if (file.fileName === SERVICE_WORKER_FILE || !served(file.fileName)) continue;
        contents.set(file.fileName, file.type === "chunk" ? file.code : file.source);
      }
      if (config.publicDir) {
        for (const path of await filesUnder(config.publicDir)) {
          const name = relative(config.publicDir, path).split(sep).join("/");
          // A `.DS_Store` would fail the install: the server answers it with a 404.
          if (served(name)) contents.set(name, await readFile(path));
        }
      }

      const build = pageBuild(contents, config.base);
      worker.code = worker.code.replaceAll(PLACEHOLDER, JSON.stringify(build));
    },
  };
}

/** The `PageBuild` of the files of `contents`, by their path under the page's folder `base`. */
export function pageBuild(contents: ReadonlyMap<string, string | Uint8Array>, base = "/"): PageBuild {
  const names = [...contents.keys()].sort();
  const hash = createHash("sha256").update(base).update("\0");
  for (const name of names) {
    hash.update(name).update("\0").update(contents.get(name) ?? "").update("\0");
  }
  return { version: hash.digest("hex").slice(0, 16), base, files: names.map((name) => base + name) };
}

/**
 * Whether the server serves the file at `path`, under the page: it serves no hidden file, whose path has a segment that
 * begins with a `.`, but those of a first `.well-known`.
 */
export function served(path: string): boolean {
  return path.split("/").every((segment, i) => !segment.startsWith(".") || (i === 0 && segment === ".well-known"));
}

async function filesUnder(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true }).catch(() => []);
  return entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
}
