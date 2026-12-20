import { createMemoryHistory } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { createPageRouter } from "#router.ts";

describe("createPageRouter", () => {
  it("finds the routes under the folder the page is served from, as on GitHub Pages", async () => {
    const history = createMemoryHistory({ initialEntries: ["/arc-pro-tuner/course"] });
    const router = createPageRouter(history, "/arc-pro-tuner/");
    await router.load();

    expect(router.state.matches.at(-1)?.routeId).toBe("/_app/course");
    expect(router.buildLocation({ to: "/" }).href).toBe("/arc-pro-tuner/");
  });
});
