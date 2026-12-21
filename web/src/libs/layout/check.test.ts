import { describe, expect, it } from "vitest";
import { checkLayout } from "./check.ts";
import { chain, defined, OVAL } from "./test-layouts.ts";

describe("checkLayout", () => {
  it("finds an oval closed, without overlap, with its powerbase: valid", () => {
    const check = checkLayout(chain(OVAL));

    expect(check).toMatchObject({ closed: true, overlapping: [], powerbases: 1, freeEnds: [], valid: true });
    expect(check.counts).toEqual({ C8435: 1, C8206: 8, C8205: 1 });
    expect(check.length).toBeCloseTo(700 + 2 * Math.PI * 370);
  });

  it("finds a layout with a piece missing open, at its two free ends", () => {
    const check = checkLayout(chain(OVAL.slice(0, -1)));

    expect(check.closed).toBe(false);
    expect(check.valid).toBe(false);
    expect(check.freeEnds.map(({ pieceId, end }) => [pieceId, end])).toEqual([
      ["p1", 0],
      ["p9", 1],
    ]);
  });

  it("finds a loop with a piece apart not closed", () => {
    const apart = { id: "x", ref: "C8205", turn: "right" as const, x: 0, y: 2000, heading: 0 };

    expect(checkLayout([...chain(OVAL), apart]).closed).toBe(false);
  });

  it("finds pieces laid on each other overlapping", () => {
    const pieces = chain(OVAL);
    const stacked = { ...defined(pieces[5]), id: "stacked", ref: "C8207" };

    expect(checkLayout([...pieces, stacked]).overlapping).toEqual(["p6", "stacked"]);
  });

  it("lets two straights lie side by side, and two curves one inside the other", () => {
    const outer = chain([["C8204", "right"], ["C8204", "right"]], { x: 0, y: -156, heading: 0 });
    const inner = chain([["C8234", "right"], ["C8234", "right"]], { x: 0, y: 0, heading: 0 }).map((piece) => ({
      ...piece,
      id: `in-${piece.id}`,
    }));
    const lanes = chain(["C8205"], { x: 0, y: 400, heading: 0 });
    const beside = chain(["C8205"], { x: 0, y: 556, heading: 0 }).map((piece) => ({ ...piece, id: "beside" }));

    expect(checkLayout([...outer, ...inner, ...lanes, ...beside]).overlapping).toEqual([]);
  });

  it("wants one powerbase, not two", () => {
    const check = checkLayout(chain(OVAL.map((ref) => (ref === "C8205" ? "C8435" : ref))));

    expect(check.closed).toBe(true);
    expect(check.powerbases).toBe(2);
    expect(check.valid).toBe(false);
  });
});
