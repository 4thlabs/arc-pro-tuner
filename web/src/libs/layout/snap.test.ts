import { describe, expect, it } from "vitest";
import { pieceOf } from "./catalog.ts";
import { checkLayout } from "./check.ts";
import { resolvePieces } from "./geometry.ts";
import { placementEndingAt, placementFrom, snapPlacement } from "./snap.ts";
import { chain, defined, OVAL } from "./test-layouts.ts";

const R2 = defined(pieceOf("C8206"));

describe("snapping", () => {
  it("starts a piece at a free end, joined to it", () => {
    const layout = chain(OVAL.slice(0, 3));
    const [, end] = checkLayout(layout).freeEnds;
    const added = { id: "new", ref: "C8206", ...placementFrom(defined(end).pose, "right") };

    expect(checkLayout([...layout, added]).freeEnds.map((free) => free.pieceId)).toEqual(["p1", "new"]);
  });

  it("ends a piece at a free end, laid backwards from it", () => {
    const layout = chain(OVAL.slice(0, 3));
    const [start] = checkLayout(layout).freeEnds;
    const added = { id: "new", ref: "C8206", ...placementEndingAt(R2, defined(start).pose, "left") };

    expect(checkLayout([...layout, added]).freeEnds.map((free) => free.pieceId)).toEqual(["p3", "new"]);
  });

  it("moves a piece dropped near a free end to join it, and leaves one dropped far away", () => {
    const layout = chain(OVAL.slice(0, 3));
    const freeEnds = checkLayout(layout).freeEnds;
    const [near] = resolvePieces([{ id: "new", ref: "C8205", turn: "right", x: -370, y: 20, heading: 0 }]);
    const [far] = resolvePieces([{ id: "far", ref: "C8205", turn: "right", x: -900, y: 600, heading: 0 }]);

    const placement = snapPlacement(defined(near), freeEnds, 100);
    expect(placement).toMatchObject({ heading: 0 });
    expect(placement?.x).toBeCloseTo(-350);
    expect(placement?.y).toBeCloseTo(0);
    expect(snapPlacement(defined(far), freeEnds, 100)).toBeNull();
  });
});
