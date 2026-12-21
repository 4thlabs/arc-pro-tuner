import { describe, expect, it } from "vitest";
import { pieceOf, type PieceSpec } from "./catalog.ts";
import { endOf, lengthOf, type Pose } from "./geometry.ts";

function spec(ref: string): PieceSpec {
  const found = pieceOf(ref);
  if (!found) throw new Error(`no piece ${ref}`);
  return found;
}

describe("endOf", () => {
  it("ends a straight its length ahead", () => {
    expect(endOf(spec("C8205"), { x: 10, y: 20, heading: 4 }, "right")).toEqual({ x: 10, y: 370, heading: 4 });
  });

  it("turns a right curve clockwise, around a centre on its right", () => {
    const end = endOf(spec("C8206"), { x: 0, y: 0, heading: 0 }, "right");

    expect(end.heading).toBe(2);
    expect(end.x).toBeCloseTo(370 * Math.SQRT1_2);
    expect(end.y).toBeCloseTo(370 * (1 - Math.SQRT1_2));
  });

  it("turns a left curve the other way, as a mirror of the right one", () => {
    const end = endOf(spec("C8206"), { x: 0, y: 0, heading: 0 }, "left");

    expect(end.heading).toBe(14);
    expect(end.x).toBeCloseTo(370 * Math.SQRT1_2);
    expect(end.y).toBeCloseTo(-370 * (1 - Math.SQRT1_2));
  });

  it("brings eight R2 45° curves back to where they started", () => {
    let pose: Pose = { x: 0, y: 0, heading: 0 };
    for (let i = 0; i < 8; i++) pose = endOf(spec("C8206"), pose, "right");

    expect(pose.heading).toBe(0);
    expect(pose.x).toBeCloseTo(0, 9);
    expect(pose.y).toBeCloseTo(0, 9);
  });
});

describe("lengthOf", () => {
  it("measures a curve along its centre line", () => {
    expect(lengthOf(spec("C8234"))).toBeCloseTo((370 * Math.PI) / 8);
    expect(lengthOf(spec("C8207"))).toBe(175);
  });
});
