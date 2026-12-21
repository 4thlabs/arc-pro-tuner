import { describe, expect, it } from "vitest";
import { generatorOptions, sameGeneration, searchOf } from "#modules/layout/helpers/generator-params.ts";

describe("searchOf", () => {
  it("keeps the valid parameters of the URL, and leaves out the others", () => {
    expect(searchOf({ seed: "123", pieces: 24, width: 240, depth: "x", style: "technical" })).toEqual({
      seed: 123,
      pieces: 24,
      width: 240,
      style: "technical",
    });
    expect(searchOf({ seed: -1, pieces: 2, width: 1.5, style: "slow" })).toEqual({});
  });
});

describe("generatorOptions", () => {
  it("measures the table in mm", () => {
    const params = { seed: 1, pieces: 20, width: 300, depth: 180, style: "fast" as const };

    expect(generatorOptions(params, { C8435: 1 })).toEqual({
      inventory: { C8435: 1 },
      pieces: 20,
      table: { width: 3000, depth: 1800 },
      style: "fast",
      seed: 1,
    });
  });
});

describe("sameGeneration", () => {
  it("needs every parameter and the same pieces owned, a reference absent being none owned", () => {
    const params = { seed: 1, pieces: 20, width: 300, depth: 180, style: "fast" as const };
    const options = generatorOptions(params, { C8435: 1, C8205: 4 });

    expect(sameGeneration(options, generatorOptions(params, { C8435: 1, C8205: 4, C8206: 0 }))).toBe(true);
    expect(sameGeneration(options, generatorOptions({ ...params, pieces: 24 }, { C8435: 1, C8205: 4 }))).toBe(false);
    expect(sameGeneration(options, generatorOptions({ ...params, depth: 200 }, { C8435: 1, C8205: 4 }))).toBe(false);
    expect(sameGeneration(options, generatorOptions({ ...params, style: "technical" }, { C8435: 1, C8205: 4 }))).toBe(
      false,
    );
    expect(sameGeneration(options, generatorOptions(params, { C8435: 1, C8205: 5 }))).toBe(false);
  });
});
