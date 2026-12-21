import { POWERBASE_REF } from "./catalog.ts";
import {
  endsJoin,
  endsOf,
  footprintOf,
  lengthOf,
  type PlacedPiece,
  type Pose,
  type ResolvedPiece,
  resolvePieces,
} from "./geometry.ts";
import { type Shape, shapeOf, shapesOverlap } from "./overlap.ts";

/** An end of a piece that no other piece joins: `end` 0 is where the piece starts, 1 where it ends. */
export type FreeEnd = { pieceId: string; end: 0 | 1; pose: Pose };

/** What is right or wrong with a layout. */
export type LayoutCheck = {
  /** The ends no piece joins. */
  freeEnds: FreeEnd[];
  /** Every piece joins the next one, in one loop that comes back to the start in the same direction. */
  closed: boolean;
  /** The ids of the pieces that overlap another. */
  overlapping: string[];
  /** How many powerbases the layout has: it needs one. */
  powerbases: number;
  /** The length of the track, along its centre line, in mm. */
  length: number;
  /** How many pieces of each reference the layout uses. */
  counts: Record<string, number>;
  /** Closed, without overlap, with one powerbase. */
  valid: boolean;
};

/** Checks a layout: its loop, its overlaps, its powerbase; and counts its pieces and its length. */
export function checkLayout(placed: readonly PlacedPiece[]): LayoutCheck {
  const pieces = resolvePieces(placed);
  const ends = pieces.map(endsOf);
  // Each end's partner, as [piece, end], or null.
  const partners = ends.map((pair, i) =>
    pair.map((pose, end) => partnerOf(ends, pose, i, end)),
  );

  const freeEnds: FreeEnd[] = [];
  pieces.forEach((piece, i) => {
    partners[i]?.forEach((partner, end) => {
      const pose = ends[i]?.[end];
      if (!partner && pose) freeEnds.push({ pieceId: piece.id, end: end === 0 ? 0 : 1, pose });
    });
  });

  const counts: Record<string, number> = {};
  for (const piece of placed) counts[piece.ref] = (counts[piece.ref] ?? 0) + 1;

  const overlapping = overlappingIds(pieces);
  const powerbases = counts[POWERBASE_REF] ?? 0;
  const closed = pieces.length > 0 && freeEnds.length === 0 && oneLoop(partners);
  return {
    freeEnds,
    closed,
    overlapping,
    powerbases,
    length: pieces.reduce((sum, piece) => sum + lengthOf(piece.spec), 0),
    counts,
    valid: closed && overlapping.length === 0 && powerbases === 1,
  };
}

function partnerOf(ends: readonly (readonly Pose[])[], pose: Pose, piece: number, end: number): [number, number] | null {
  for (let other = 0; other < ends.length; other++) {
    const pair = ends[other] ?? [];
    for (let otherEnd = 0; otherEnd < pair.length; otherEnd++) {
      const candidate = pair[otherEnd];
      if ((other !== piece || otherEnd !== end) && candidate && endsJoin(pose, candidate)) return [other, otherEnd];
    }
  }
  return null;
}

/** Whether, from the first piece, the joins go through every piece and come back to it. */
function oneLoop(partners: readonly (readonly ([number, number] | null)[])[]): boolean {
  const seen = new Set<number>();
  let piece = 0;
  let end = 1;
  while (!seen.has(piece)) {
    seen.add(piece);
    const next = partners[piece]?.[end];
    if (!next) return false;
    // The partner is entered by the end it joins with, and left by its other end.
    [piece, end] = [next[0], 1 - next[1]];
  }
  return piece === 0 && seen.size === partners.length;
}

function overlappingIds(pieces: readonly ResolvedPiece[]): string[] {
  const shapes: Shape[] = pieces.map((piece) => shapeOf(footprintOf(piece)));
  const ids = new Set<string>();
  shapes.forEach((shape, i) => {
    for (let j = i + 1; j < shapes.length; j++) {
      const other = shapes[j];
      if (other && shapesOverlap(shape, other)) {
        ids.add(pieces[i]?.id ?? "");
        ids.add(pieces[j]?.id ?? "");
      }
    }
  });
  return pieces.map((piece) => piece.id).filter((id) => ids.has(id));
}
