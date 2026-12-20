import { describe, expect, it } from "vitest";
import { buildProfile } from "./profile.ts";

describe("buildProfile", () => {
  it("is linear from 0 to 255 with the linear settings", () => {
    const values = buildProfile({ deadzone: 0, start: 0, max: 100, curve: 1 });

    expect(values).toHaveLength(64);
    expect(values[0]).toBe(0);
    expect(values[63]).toBe(255);
    expect(values[31]).toBe(Math.round((31 / 63) * 255));
  });

  it("gives nothing in the dead zone, then starts at `start`", () => {
    const values = buildProfile({ deadzone: 3, start: 10, max: 50, curve: 1 });

    expect(values.slice(0, 3)).toEqual([0, 0, 0]);
    expect(values[3]).toBe(Math.round(10 * 2.55));
    expect(values[63]).toBe(Math.round(50 * 2.55));
  });

  it("starts softer with a curve above 1", () => {
    const linear = buildProfile({ deadzone: 0, start: 0, max: 100, curve: 1 });
    const soft = buildProfile({ deadzone: 0, start: 0, max: 100, curve: 2 });

    expect(soft[20]).toBeLessThan(linear[20] ?? 0);
  });
});
