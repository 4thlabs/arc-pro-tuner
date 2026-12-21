import { type PieceSpec, pieceOf, TRACK_WIDTH } from "./catalog.ts";

/** A point on the table, in mm. The y axis points down, as in SVG. */
export type Point = { x: number; y: number };

/**
 * A point and a direction. Directions are multiples of 22.5°: `heading` counts them clockwise from the x axis, 0 to 15.
 */
export type Pose = Point & { heading: number };

/** Which way a curve turns, seen from a car that drives from the piece's start to its end. */
export type Turn = "left" | "right";

/** A piece laid on the table: its reference, where it starts and in which direction, and which way it turns. */
export type LaidPiece = Pose & { ref: string; turn: Turn };

/** A piece of the layout being edited: a laid piece, and the id the editor knows it by. */
export type PlacedPiece = LaidPiece & { id: string };

/** A piece on the table, with its catalog entry. */
export type ResolvedPiece = PlacedPiece & { spec: PieceSpec };

/** The number of directions: 16 × 22.5°. */
export const HEADINGS = 16;

/** How far apart two ends may be and still join, in mm: what the floats lose along a loop. */
export const JOINT_TOLERANCE = 1;

const STEP_RADIANS = Math.PI / 8;
/** Each direction's unit vector, exact on the axes: a loop of straights closes without drift. */
const UNIT: readonly Point[] = Array.from({ length: HEADINGS }, (_, i) => ({
  x: exact(Math.cos(i * STEP_RADIANS)),
  y: exact(Math.sin(i * STEP_RADIANS)),
}));
/** What the footprint loses on each side and at each end, in mm: pieces that only touch do not overlap. */
const FOOTPRINT_MARGIN = 1;
/** The footprint's arcs are cut into chords of at most this angle. */
const ARC_STEP_RADIANS = Math.PI / 32;

function exact(value: number): number {
  const rounded = Math.round(value);
  return Math.abs(value - rounded) < 1e-12 ? rounded : value;
}

/** `heading` brought to 0..15. */
export function normalizeHeading(heading: number): number {
  return ((heading % HEADINGS) + HEADINGS) % HEADINGS;
}

/** The unit vector of `heading`. */
export function directionOf(heading: number): Point {
  return UNIT[normalizeHeading(heading)] ?? { x: 1, y: 0 };
}

/** The angle a piece turns by, in steps of 22.5°: positive clockwise. */
export function turnOf(spec: PieceSpec, turn: Turn): number {
  if (spec.kind !== "curve") return 0;
  return turn === "right" ? spec.steps : -spec.steps;
}

/** The length of a piece along its centre line, in mm. */
export function lengthOf(spec: PieceSpec): number {
  return spec.kind === "curve" ? spec.radius * spec.steps * STEP_RADIANS : spec.length;
}

/** The distance from a piece's start to its end, in mm. */
export function spanOf(spec: PieceSpec): number {
  return spec.kind === "curve" ? 2 * spec.radius * Math.sin((spec.steps * STEP_RADIANS) / 2) : spec.length;
}

/** The pieces whose reference the catalog knows, with their entry. */
export function resolvePieces(pieces: readonly PlacedPiece[]): ResolvedPiece[] {
  return pieces.flatMap((piece) => {
    const spec = pieceOf(piece.ref);
    return spec ? [{ ...piece, spec }] : [];
  });
}

/**
 * The point `along` mm down a piece's centre line, moved `offset` mm to the right of a car that drives it from its start.
 */
export function pointOn(spec: PieceSpec, start: Pose, turn: Turn, along: number, offset = 0): Point {
  const forward = directionOf(start.heading);
  const right = directionOf(start.heading + 4);
  if (spec.kind !== "curve") {
    return { x: start.x + along * forward.x + offset * right.x, y: start.y + along * forward.y + offset * right.y };
  }
  // The centre is on the side the curve turns to; a point to the right is nearer to it on a right curve.
  const sign = turn === "right" ? 1 : -1;
  const centre = { x: start.x + sign * spec.radius * right.x, y: start.y + sign * spec.radius * right.y };
  const radius = spec.radius - sign * offset;
  const angle = Math.atan2(start.y - centre.y, start.x - centre.x) + (sign * along) / spec.radius;
  return { x: centre.x + radius * Math.cos(angle), y: centre.y + radius * Math.sin(angle) };
}

/** Where a piece ends, and the direction it ends in. */
export function endOf(spec: PieceSpec, start: Pose, turn: Turn): Pose {
  const heading = normalizeHeading(start.heading + turnOf(spec, turn));
  if (spec.kind !== "curve") {
    const forward = directionOf(start.heading);
    return { x: start.x + spec.length * forward.x, y: start.y + spec.length * forward.y, heading };
  }
  // From the centre, with the exact unit vectors: the start is opposite the side the curve turns to.
  const sign = turn === "right" ? 1 : -1;
  const right = directionOf(start.heading + 4);
  const centre = { x: start.x + sign * spec.radius * right.x, y: start.y + sign * spec.radius * right.y };
  const out = directionOf(start.heading + 4 * sign + 8 + sign * spec.steps);
  return { x: centre.x + spec.radius * out.x, y: centre.y + spec.radius * out.y, heading };
}

/**
 * The two ends of a piece, each with the direction that leaves the piece there: another piece joins an end by starting
 * from it in that direction.
 */
export function endsOf(piece: ResolvedPiece): [Pose, Pose] {
  return [{ x: piece.x, y: piece.y, heading: normalizeHeading(piece.heading + 8) }, endOf(piece.spec, piece, piece.turn)];
}

/** The middle of a piece's centre line. */
export function middleOf(piece: ResolvedPiece): Point {
  return pointOn(piece.spec, piece, piece.turn, lengthOf(piece.spec) / 2);
}

/**
 * The outline of what a piece covers on the table, a little smaller than the piece: two pieces that only touch, end to
 * end or side by side, do not overlap.
 */
export function footprintOf(piece: ResolvedPiece): Point[] {
  const { spec, turn } = piece;
  const half = TRACK_WIDTH / 2 - FOOTPRINT_MARGIN;
  const length = lengthOf(spec);
  const from = FOOTPRINT_MARGIN;
  const to = length - FOOTPRINT_MARGIN;
  const chords = spec.kind === "curve" ? Math.max(1, Math.ceil((to - from) / spec.radius / ARC_STEP_RADIANS)) : 1;
  const stations = Array.from({ length: chords + 1 }, (_, i) => from + ((to - from) * i) / chords);
  return [
    ...stations.map((along) => pointOn(spec, piece, turn, along, half)),
    ...stations.toReversed().map((along) => pointOn(spec, piece, turn, along, -half)),
  ];
}

/** The centre line of a lane (`offset` mm to the right of the centre), as points close enough to draw it. */
export function laneOf(piece: ResolvedPiece, offset: number): Point[] {
  const { spec, turn } = piece;
  const length = lengthOf(spec);
  const chords = spec.kind === "curve" ? Math.max(2, Math.ceil(length / spec.radius / ARC_STEP_RADIANS)) : 1;
  return Array.from({ length: chords + 1 }, (_, i) => pointOn(spec, piece, turn, (length * i) / chords, offset));
}

/** Whether two ends join: at the same point, in opposite directions. */
export function endsJoin(a: Pose, b: Pose): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) <= JOINT_TOLERANCE && normalizeHeading(a.heading - b.heading) === 8;
}

/** The distance between two points. */
export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
