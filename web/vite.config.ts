import { fileURLToPath } from "node:url";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { debugApi } from "./server/debug-api.ts";
import {
  SERVICE_WORKER_ENTRY,
  SERVICE_WORKER_FILE,
  serviceWorkerBuild,
} from "./src/service-worker/build-plugin.ts";

export default defineConfig({
  // The folder the page is served from: `/`, or `/<repo>/` on GitHub Pages, which the Pages workflow sets.
  base: process.env.ARC_BASE ?? "/",
  plugins: [
    // Before React's plugin, as the router's asks. `tsr.config.json` says where the routes and their tree are.
    tanstackRouter({ target: "react", autoCodeSplitting: process.env.VITEST === undefined }),
    react(),
    serviceWorkerBuild(),
    // The debug server's api under `vite` and `vite preview` too: `ARC_TRACE_FILE=trace.log npm run dev` keeps a trace.
    {
      name: "arc:debug-api",
      configureServer: (server) =>
        void server.middlewares.use(debugApi({ traceFile: process.env.ARC_TRACE_FILE, base: server.config.base })),
      configurePreviewServer: (server) =>
        void server.middlewares.use(debugApi({ traceFile: process.env.ARC_TRACE_FILE, base: server.config.base })),
    },
  ],
  build: {
    rolldownOptions: {
      // The page, and its service worker, which keeps its name: the browser finds it again at `sw.js`.
      input: {
        index: fileURLToPath(new URL("index.html", import.meta.url)),
        [SERVICE_WORKER_ENTRY]: fileURLToPath(new URL("src/service-worker/sw.ts", import.meta.url)),
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === SERVICE_WORKER_ENTRY ? SERVICE_WORKER_FILE : "assets/[name]-[hash].js",
      },
    },
  },
});
