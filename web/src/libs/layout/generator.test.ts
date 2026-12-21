import { describe, expect, it } from "vitest";
import { checkLayout } from "./check.ts";
import { type GeneratorOptions, generateLayout } from "./generator.ts";
import { boxOf } from "./overlap.ts";
import { footprintOf, resolvePieces } from "./geometry.ts";

const STARTER = { C8435: 1, C8205: 6, C8207: 2, C8206: 8, C8234: 4 };
const MANY = { C8435: 1, C8205: 10, C8207: 4, C8200: 4, C8236: 4, C8278: 4, C8202: 4, C8234: 8, C8206: 12, C8204: 8, C8235: 8 };

function options(overrides: Partial<GeneratorOptions> = {}): GeneratorOptions {
  return { inventory: STARTER, pieces: 20, table: { width: 3000, depth: 1800 }, style: "fast", seed: 1, ...overrides };
}

function laid(result: ReturnType<typeof generateLayout>) {
  if (!("pieces" in result)) throw new Error(`no layout: ${result.failure}`);
  return result.pieces.map((piece, i) => ({ ...piece, id: `p${i}` }));
}

describe("generateLayout", () => {
  it("generates a valid layout from the powerbase, with the pieces owned, that fits on the table", () => {
    for (const [inventory, style] of [
      [STARTER, "fast"],
      [MANY, "technical"],
    ] as const) {
      for (const seed of [1, 2, 3]) {
        const pieces = laid(generateLayout(options({ inventory, style, seed })));
        const check = checkLayout(pieces);
        const box = boxOf(resolvePieces(pieces).flatMap(footprintOf));

        expect(check.valid).toBe(true);
        expect(pieces[0]).toMatchObject({ ref: "C8435", x: 0, y: 0, heading: 0 });
        expect(pieces.length).toBeGreaterThanOrEqual(15);
        expect(pieces.length).toBeLessThanOrEqual(20);
        for (const [ref, count] of Object.entries(check.counts)) {
          expect(count).toBeLessThanOrEqual(inventory[ref as keyof typeof inventory]);
        }
        expect(box.maxX - box.minX).toBeLessThanOrEqual(3000);
        expect(box.maxY - box.minY).toBeLessThanOrEqual(1800);
      }
    }
  });

  it("stands for the powerbase with shorter straights when there is no standard straight", () => {
    const inventory = { C8435: 1, C8207: 8, C8206: 16, C8234: 4 };

    for (const [pieces, seed] of [
      [20, 1],
      [20, 2],
      [24, 3],
    ] as const) {
      const layout = laid(generateLayout(options({ inventory, pieces, seed })));
      const check = checkLayout(layout);

      expect(check.valid).toBe(true);
      expect(layout.length).toBeGreaterThanOrEqual(pieces * 0.75);
      expect(check.counts.C8207 ?? 0).toBeLessThanOrEqual(8);
    }
  });

  it("generates the same layout from the same seed, and others from other seeds", () => {
    const first = generateLayout(options({ seed: 42 }));

    expect(generateLayout(options({ seed: 42 }))).toEqual(first);
    const others = [43, 44, 45, 46].map((seed) => JSON.stringify(generateLayout(options({ seed }))));
    expect(others.some((other) => other !== JSON.stringify(first))).toBe(true);
  });

  it("needs the powerbase", () => {
    expect(generateLayout(options({ inventory: { C8205: 4, C8206: 8 } }))).toEqual({ failure: "no-powerbase" });
  });

  it("finds nothing when the pieces cannot close a loop, or the table is too small", () => {
    expect(generateLayout(options({ inventory: { C8435: 1, C8205: 4 } }))).toEqual({ failure: "not-found" });
    expect(generateLayout(options({ table: { width: 800, depth: 800 } }))).toEqual({ failure: "not-found" });
  });
});
