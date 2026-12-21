import type { PieceSpec } from "./catalog.ts";
import type { FreeEnd } from "./check.ts";
import { distance, endOf, endsOf, normalizeHeading, type Point, type Pose, type ResolvedPiece, type Turn } from "./geometry.ts";

/** Where a piece starts, and which way it turns, on the table. */
export type Placement = Pose & { turn: Turn };

/** A piece's placement that starts at a free end, going on from it. */
export function placementFrom(end: Pose, turn: Turn): Placement {
  return { x: end.x, y: end.y, heading: normalizeHeading(end.heading), turn };
}

/**
 * The placement of a piece whose end (rather than its start) joins the free end `end`: the piece goes the other way,
 * so it is laid from `end` backwards, where it turns the other way, and its start is where that ends.
 */
export function placementEndingAt(spec: PieceSpec, end: Pose, turn: Turn): Placement {
  const backwards = endOf(spec, end, turn === "right" ? "left" : "right");
  return { x: backwards.x, y: backwards.y, heading: normalizeHeading(backwards.heading + 8), turn };
}

/** The free end nearest to `point`, within `reach` mm, of a piece other than `pieceId`. */
export function nearestFreeEnd(
  freeEnds: readonly FreeEnd[],
  point: Point,
  reach: number,
  pieceId: string | null = null,
): FreeEnd | null {
  let best: FreeEnd | null = null;
  let bestDistance = reach;
  for (const end of freeEnds) {
    const gap = distance(end.pose, point);
    if (end.pieceId !== pieceId && gap <= bestDistance) {
      best = end;
      bestDistance = gap;
    }
  }
  return best;
}

/**
 * Where `piece` goes once dropped: if one of its ends is within `reach` mm of a free end of another piece, it moves to
 * join it; otherwise null.
 */
export function snapPlacement(piece: ResolvedPiece, freeEnds: readonly FreeEnd[], reach: number): Placement | null {
  const [start, end] = endsOf(piece);
  const toStart = nearestFreeEnd(freeEnds, start, reach, piece.id);
  const toEnd = nearestFreeEnd(freeEnds, end, reach, piece.id);
  if (toStart && (!toEnd || distance(toStart.pose, start) <= distance(toEnd.pose, end))) {
    return placementFrom(toStart.pose, piece.turn);
  }
  return toEnd ? placementEndingAt(piece.spec, toEnd.pose, piece.turn) : null;
}
