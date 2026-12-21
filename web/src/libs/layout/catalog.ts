// The Scalextric Sport pieces the layouts are built from, by catalog reference. The dimensions come from public
// sources and are still to verify on real pieces: see doc/track-pieces.md.

/** The width of the track, in mm: two lanes. */
export const TRACK_WIDTH = 156;

/** The distance from the track's centre line to each lane, in mm. */
export const LANE_OFFSET = 39;

/** A piece that goes straight: a straight, or the powerbase. */
export type StraightPiece = { ref: string; name: string; kind: "straight" | "powerbase"; length: number };

/** A curve: a part of a circle, `steps` × 22.5°, of `radius` mm at the track's centre line. */
export type CurvePiece = { ref: string; name: string; kind: "curve"; radiusClass: number; radius: number; steps: number };

/** A piece of the catalog. */
export type PieceSpec = StraightPiece | CurvePiece;

/** The reference of the ARC Pro powerbase's piece: a layout has one. */
export const POWERBASE_REF = "C8435";

/** The radius of each curve's class, at the track's centre line: each is one track width larger than the one inside. */
const RADIUS = { 1: 214, 2: 370, 3: 526, 4: 682 } as const;

function curve(ref: string, radiusClass: keyof typeof RADIUS, steps: number): CurvePiece {
  return { ref, name: `R${radiusClass} curve ${steps * 22.5}°`, kind: "curve", radiusClass, radius: RADIUS[radiusClass], steps };
}

/** The pieces a layout can use, in the order the page lists them. */
export const PIECES: readonly PieceSpec[] = [
  { ref: POWERBASE_REF, name: "ARC Pro powerbase", kind: "powerbase", length: 350 },
  { ref: "C8205", name: "Standard straight", kind: "straight", length: 350 },
  { ref: "C8207", name: "Half straight", kind: "straight", length: 175 },
  // Sold as "87 mm": four make a standard straight.
  { ref: "C8200", name: "Quarter straight", kind: "straight", length: 87.5 },
  { ref: "C8236", name: "Short straight", kind: "straight", length: 78 },
  curve("C8278", 1, 1),
  curve("C8202", 1, 2),
  curve("C8234", 2, 1),
  curve("C8206", 2, 2),
  curve("C8204", 3, 1),
  curve("C8235", 4, 1),
];

const BY_REF = new Map(PIECES.map((piece) => [piece.ref, piece]));

/** The piece of reference `ref`, or undefined if the catalog does not know it. */
export function pieceOf(ref: string): PieceSpec | undefined {
  return BY_REF.get(ref);
}
