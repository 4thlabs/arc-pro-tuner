import { pieceOf } from "./catalog.ts";
import { endOf, type PlacedPiece, type Pose, type Turn } from "./geometry.ts";

/** Pieces laid one after the other from `start`, for the tests: `[ref, turn]` each, a curve turning right by default. */
export function chain(pieces: readonly (string | [string, Turn])[], start: Pose = { x: 0, y: 0, heading: 0 }): PlacedPiece[] {
  let pose = start;
  return pieces.map((entry, i) => {
    const [ref, turn] = typeof entry === "string" ? [entry, "right" as const] : entry;
    const spec = pieceOf(ref);
    if (!spec) throw new Error(`no piece ${ref}`);
    const piece = { id: `p${i + 1}`, ref, turn, ...pose };
    pose = endOf(spec, pose, turn);
    return piece;
  });
}

/** The smallest oval: the powerbase, a half circle of R2 curves, a straight, and the other half circle. */
export const OVAL = ["C8435", "C8206", "C8206", "C8206", "C8206", "C8205", "C8206", "C8206", "C8206", "C8206"];

/** `value`, which the test expects to be there. */
export function defined<T>(value: T | undefined | null): T {
  if (value === undefined || value === null) throw new Error("expected a value");
  return value;
}
