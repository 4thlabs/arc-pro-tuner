import { beforeEach, describe, expect, it } from "vitest";
import { debugFlag } from "#modules/debug/helpers/debug-flag.ts";

beforeEach(() => localStorage.clear());

describe("debugFlag", () => {
  it("turns on with ?debug, stays on, and turns off with ?debug=0", () => {
    expect(debugFlag(localStorage, "")).toBe(false);
    expect(debugFlag(localStorage, "?debug")).toBe(true);
    expect(debugFlag(localStorage, "")).toBe(true);
    expect(debugFlag(localStorage, "?debug=0")).toBe(false);
    expect(debugFlag(localStorage, "")).toBe(false);
  });
});
