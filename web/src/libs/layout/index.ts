// The track layouts: the catalog of pieces, their geometry, the check of a layout, snapping, and the generator.
// Plain TypeScript, no React.
export {
  type CurvePiece,
  LANE_OFFSET,
  PIECES,
  type PieceSpec,
  pieceOf,
  POWERBASE_REF,
  type StraightPiece,
  TRACK_WIDTH,
} from "./catalog.ts";
export { checkLayout, type FreeEnd, type LayoutCheck } from "./check.ts";
export {
  type GeneratorFailure,
  type GeneratorOptions,
  type GeneratorResult,
  type GeneratorStyle,
  generateLayout,
} from "./generator.ts";
export {
  directionOf,
  distance,
  endsOf,
  footprintOf,
  HEADINGS,
  type LaidPiece,
  laneOf,
  lengthOf,
  middleOf,
  normalizeHeading,
  type PlacedPiece,
  type Point,
  type Pose,
  type ResolvedPiece,
  resolvePieces,
  type Turn,
} from "./geometry.ts";
export { type Box, boxOf } from "./overlap.ts";
export { MAX_SEED, randomSeed, seededRandom } from "./random.ts";
export { nearestFreeEnd, type Placement, placementEndingAt, placementFrom, snapPlacement } from "./snap.ts";
