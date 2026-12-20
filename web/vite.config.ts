import { fileURLToPath } from "node:url";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import {
  SERVICE_WORKER_ENTRY,
  SERVICE_WORKER_FILE,
  serviceWorkerBuild,
} from "./src/service-worker/build-plugin.ts";

export default defineConfig({
  plugins: [
    // Before React's plugin, as the router's asks. `tsr.config.json` says where the routes and their tree are.
    tanstackRouter({ target: "react", autoCodeSplitting: process.env.VITEST === undefined }),
    react(),
    serviceWorkerBuild(),
  ],
  // `.vite/manifest.json` names the files Vite hashed, which the server's `.page(..)` keeps a year.
  build: {
    manifest: true,
    rolldownOptions: {
      // The page, and its service worker, which keeps its name: the browser finds it again at `/sw.js`.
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
  server: {
    proxy: {
      // The server's `url` in the workspace's Cargo.toml, `[[workspace.metadata.quoll.server]]`: the two change together.
      "/api": "http://127.0.0.1:3021",
    },
  },
});
