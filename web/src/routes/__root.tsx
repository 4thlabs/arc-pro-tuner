import { createRootRouteWithContext } from "@tanstack/react-router";
import type { RouterContext } from "#router.ts";

/** The root of every route, which hands them the router's context. The frame is `_app`'s. */
export const Route = createRootRouteWithContext<RouterContext>()({});
