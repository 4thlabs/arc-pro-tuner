import { createRouter, type RouterHistory } from "@tanstack/react-router";
import { routeTree } from "#routeTree.gen.ts";

/**
 * The router of the page, on the routes of `src/routes/`, on the browser's history unless `history` is given. Its paths
 * are under the folder the page is served from, `basepath`: `/arc-pro-tuner/` on GitHub Pages.
 */
export function createPageRouter(history?: RouterHistory, basepath = import.meta.env.BASE_URL) {
  return createRouter({
    routeTree,
    basepath,
    ...(history ? { history } : {}),
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createPageRouter>;
  }
}
