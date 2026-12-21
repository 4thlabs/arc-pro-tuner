import { type PieceSpec, PIECES, POWERBASE_REF, pieceOf } from "./catalog.ts";
import {
  distance,
  endOf,
  footprintOf,
  JOINT_TOLERANCE,
  type LaidPiece,
  lengthOf,
  normalizeHeading,
  type Pose,
  spanOf,
  type Turn,
  turnOf,
} from "./geometry.ts";
import { type Box, type Shape, shapeOf, shapesOverlap, unionOf } from "./overlap.ts";
import { seededRandom } from "./random.ts";

/** `fast`: long straights and wide curves. `technical`: tight curves and short pieces. */
export type GeneratorStyle = "fast" | "technical";

/** What a layout is generated from. */
export type GeneratorOptions = {
  /** How many pieces of each reference there are to use. */
  inventory: Readonly<Record<string, number>>;
  /** The most pieces the layout has, the powerbase included: it has at least three quarters of them. */
  pieces: number;
  /** The table the layout must fit on, in mm, the powerbase along its width. */
  table: { width: number; depth: number };
  style: GeneratorStyle;
  /** The same seed, with the same options, gives the same layout. */
  seed: number;
  /** How many pieces the search may try before it gives up. */
  budget?: number;
};

/** Why no layout came out. */
export type GeneratorFailure = "no-powerbase" | "not-found";

/** A layout, or why there is none. */
export type GeneratorResult = { pieces: LaidPiece[] } | { failure: GeneratorFailure };

const DEFAULT_BUDGET = 100_000;
/** How many times each search starts again, each with its share of the budget. */
const ATTEMPTS = 20;
/** A simple loop turns once: 16 × 22.5°, one way or the other. */
const FULL_TURN = 16;

/** How likely each piece is to be tried first, by style: a straight by its length, a curve by its radius. */
const WEIGHTS: Record<GeneratorStyle, (spec: PieceSpec) => number> = {
  fast: (spec) => (spec.kind === "curve" ? ([0.3, 1, 2, 3][spec.radiusClass - 1] ?? 1) : 1 + spec.length / 175),
  technical: (spec) => (spec.kind === "curve" ? ([3, 2, 1, 0.7][spec.radiusClass - 1] ?? 1) : 0.5 + 87.5 / spec.length),
};

type Choice = { spec: PieceSpec; turn: Turn; weight: number };

/**
 * Where a step ends, exactly. The 16 directions' unit vectors are opposite in pairs, and the 8 others are independent
 * over the rationals: a point is a sum of whole half-millimetres along each of the 8 (every catalog length is a whole
 * number of them), and a loop closes when the 8 sums are 0. Two points can be a millimetre apart and far apart in these
 * sums: no pieces lead from one to the other.
 */
type Exact = readonly number[];
type Step = { spec: PieceSpec; piece: LaidPiece; shape: Shape; box: Box; end: Pose; exact: Exact; turned: number };
type Fits = (step: Step, laid: readonly Step[]) => boolean;

/** What a search must reach, and with how many steps, the powerbase included. */
type Goal = {
  fewest: number;
  most: number;
  /** How far the layout must turn, one way or the other, in steps of 22.5°. */
  turn: number;
  /** Whether the last step reaches the goal. */
  reached(last: Step): boolean;
  /** Whether the goal can still be reached from `last`, with `room` more pieces of those `left`. */
  reachable(last: Step, room: number, left: ReadonlyMap<PieceSpec, number>): boolean;
  /** The layout, from the steps that reach the goal; null if they cannot make one. */
  complete(steps: readonly Step[]): Step[] | null;
};

/**
 * A closed layout from the inventory's pieces, found by a backtracking search from the powerbase. Each step tries the
 * pieces left, in an order the seed and the style draw, and goes back when the layout overlaps itself, leaves the table,
 * can no longer come back to the start with the pieces left, or can no longer turn round.
 *
 * Such a loop closes only when its pieces cancel exactly, which a random search finds with few kinds of pieces, rarely
 * with many. If it does not, half a loop is searched instead, from the powerbase to the opposite direction: the same
 * pieces again, after straights as long as the powerbase (a standard straight, or two half straights...), bring it back to
 * the start, as the half turned round.
 */
export function generateLayout(options: GeneratorOptions): GeneratorResult {
  const powerbase = pieceOf(POWERBASE_REF);
  if (powerbase?.kind !== "powerbase" || (options.inventory[POWERBASE_REF] ?? 0) < 1) return { failure: "no-powerbase" };

  const random = seededRandom(options.seed);
  const owned = new Map<PieceSpec, number>();
  for (const spec of PIECES) {
    const count = Math.max(0, Math.floor(options.inventory[spec.ref] ?? 0));
    if (spec !== powerbase && count > 0) owned.set(spec, count);
  }
  const available = [...owned.values()].reduce((sum, count) => sum + count, 1);
  const most = Math.min(Math.floor(options.pieces), available);
  const fewest = Math.max(4, Math.ceil(most * 0.75));
  const choices = choicesOf(owned, options.style);
  const start: Pose = { x: 0, y: 0, heading: 0 };
  const first = place(powerbase, start, "right", null);
  const fits: Fits = (step, laid) =>
    step.box.maxX - step.box.minX <= options.table.width &&
    step.box.maxY - step.box.minY <= options.table.depth &&
    !laid.some((placed) => shapesOverlap(placed.shape, step.shape));
  const budget = Math.floor((options.budget ?? DEFAULT_BUDGET) / 2);

  const loop = search(first, choices, owned, random, budget, fits, {
    fewest,
    most,
    turn: FULL_TURN,
    reached: (last) => last.end.heading === start.heading && last.exact.every((length) => length === 0),
    reachable: (last, room, left) =>
      distance(last.end, start) <= JOINT_TOLERANCE + reachOf(left, room, spanOf) &&
      sumOf(last.exact.map(Math.abs)) <= reachOf(left, room, exactReachOf),
    complete: (steps) => [...steps],
  });
  if (loop) return { pieces: loop.map((step) => step.piece) };

  // Half a turn: each piece twice, and straights as long as the powerbase to stand for it in the second half. The
  // layout has the half's steps twice, but the powerbase once and those straights instead.
  const twin = straightsOf(owned, powerbase.length);
  if (!twin) return { failure: "not-found" };
  const pairs = new Map<PieceSpec, number>();
  for (const [spec, count] of owned) {
    pairs.set(spec, Math.floor((count - twin.filter((straight) => straight === spec).length) / 2));
  }
  const half = search(first, choices, pairs, random, budget, fits, {
    fewest: Math.ceil((fewest + 1 - twin.length) / 2),
    most: Math.floor((most + 1 - twin.length) / 2),
    turn: FULL_TURN / 2,
    reached: (last) => Math.abs(last.turned) === FULL_TURN / 2,
    reachable: () => true,
    complete: (steps) => secondHalf(steps, twin, fits),
  });
  return half ? { pieces: half.map((step) => step.piece) } : { failure: "not-found" };
}

/** The pieces to try: each reference owned, and each curve both ways. */
function choicesOf(owned: ReadonlyMap<PieceSpec, number>, style: GeneratorStyle): Choice[] {
  return [...owned.keys()].flatMap((spec): Choice[] => {
    const weight = WEIGHTS[style](spec);
    return spec.kind === "curve"
      ? [
          { spec, turn: "right", weight },
          { spec, turn: "left", weight },
        ]
      : [{ spec, turn: "right", weight }];
  });
}

/**
 * The fewest straights owned (four at most) whose lengths add up to `length`, longest first: a standard straight, or
 * two half straights... Null if none do.
 */
function straightsOf(owned: ReadonlyMap<PieceSpec, number>, length: number): PieceSpec[] | null {
  const straights = [...owned.keys()]
    .filter((spec) => spec.kind === "straight")
    .sort((a, b) => lengthOf(b) - lengthOf(a));
  let best: PieceSpec[] | null = null;
  const pick = (from: number, left: number, chosen: PieceSpec[]) => {
    if (left === 0) {
      if (!best || chosen.length < best.length) best = chosen;
      return;
    }
    if (chosen.length === 4 || (best && chosen.length + 1 >= best.length)) return;
    straights.slice(from).forEach((spec, i) => {
      const used = chosen.filter((other) => other === spec).length;
      if (lengthOf(spec) <= left && used < (owned.get(spec) ?? 0)) pick(from + i, left - lengthOf(spec), [...chosen, spec]);
    });
  };
  pick(0, length, []);
  return best;
}

/**
 * The layout from its first half: the straights that stand for the powerbase, then the same pieces. Null if one leaves
 * the table or overlaps another.
 */
function secondHalf(steps: readonly Step[], twin: readonly PieceSpec[], fits: Fits): Step[] | null {
  const laid = [...steps];
  const pieces: [PieceSpec, Turn][] = [
    ...twin.map((spec): [PieceSpec, Turn] => [spec, "right"]),
    ...steps.slice(1).map((step): [PieceSpec, Turn] => [step.spec, step.piece.turn]),
  ];
  for (const [spec, turn] of pieces) {
    const previous = laid.at(-1);
    if (!previous) return null;
    const step = place(spec, previous.end, turn, previous);
    if (!fits(step, laid)) return null;
    laid.push(step);
  }
  return laid;
}

/**
 * The backtracking search, in `ATTEMPTS` runs that share `budget`: a depth-first search stays under its first choices,
 * so each run starts again from others.
 */
function search(
  first: Step,
  choices: readonly Choice[],
  owned: ReadonlyMap<PieceSpec, number>,
  random: () => number,
  budget: number,
  fits: Fits,
  goal: Goal,
): Step[] | null {
  const left = new Map(owned);
  const steps: Step[] = [first];
  let tries = 0;

  const run = (): Step[] | null => {
    const last = steps.at(-1) ?? first;
    if (steps.length >= goal.fewest && goal.reached(last)) {
      const layout = goal.complete(steps);
      if (layout) return layout;
    }
    const room = goal.most - steps.length;
    if (room <= 0 || !canTurn(last, room, left, goal.turn) || !goal.reachable(last, room, left)) return null;

    for (const choice of drawOrder(choices, random)) {
      const count = left.get(choice.spec) ?? 0;
      if (count === 0) continue;
      if (--tries < 0) return null;
      const step = place(choice.spec, last.end, choice.turn, last);
      if (!fits(step, steps)) continue;

      left.set(choice.spec, count - 1);
      steps.push(step);
      const layout = run();
      if (layout) return layout;
      steps.pop();
      left.set(choice.spec, count);
      if (tries < 0) return null;
    }
    return null;
  };

  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    tries = Math.floor(budget / ATTEMPTS);
    steps.splice(1);
    for (const [spec, count] of owned) left.set(spec, count);
    const layout = run();
    if (layout) return layout;
  }
  return null;
}

/** Whether `room` more pieces of those left can turn the layout `turn` steps from the start, one way or the other. */
function canTurn(last: Step, room: number, left: ReadonlyMap<PieceSpec, number>, turn: number): boolean {
  const needed = Math.min(Math.abs(turn - last.turned), Math.abs(-turn - last.turned));
  return reachOf(left, room, (spec) => (spec.kind === "curve" ? spec.steps : 0)) >= needed;
}

/** The most a piece moves the exact sums, in half-millimetres: a curve moves two of them by its radius. */
function exactReachOf(spec: PieceSpec): number {
  return spec.kind === "curve" ? spec.radius * 4 : spec.length * 2;
}

/** The sum of `measure` over the `room` pieces left that measure the most. */
function reachOf(left: ReadonlyMap<PieceSpec, number>, room: number, measure: (spec: PieceSpec) => number): number {
  const values: number[] = [];
  for (const [spec, count] of left) {
    for (let i = 0; i < Math.min(count, room); i++) values.push(measure(spec));
  }
  return sumOf(values.sort((a, b) => b - a).slice(0, room));
}

function sumOf(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0);
}

/** The choices in a random order, the heavier ones more likely first (Efraimidis–Spirakis). */
function drawOrder(choices: readonly Choice[], random: () => number): Choice[] {
  return choices
    .map((choice) => ({ choice, key: random() ** (1 / choice.weight) }))
    .sort((a, b) => b.key - a.key)
    .map(({ choice }) => choice);
}

const EXACT_ORIGIN: Exact = Array.from({ length: 8 }, () => 0);

function place(spec: PieceSpec, from: Pose, turn: Turn, previous: Step | null): Step {
  const piece: LaidPiece = { ref: spec.ref, x: from.x, y: from.y, heading: from.heading, turn };
  const shape = shapeOf(footprintOf({ ...piece, id: "", spec }));
  return {
    spec,
    piece,
    shape,
    box: previous ? unionOf(previous.box, shape.box) : shape.box,
    end: endOf(spec, from, turn),
    exact: move(previous?.exact ?? EXACT_ORIGIN, spec, from.heading, turn),
    turned: (previous?.turned ?? 0) + turnOf(spec, turn),
  };
}

/** `exact` moved by a piece laid from `heading`: a curve goes from its start to its centre, then out to its end. */
function move(exact: Exact, spec: PieceSpec, heading: number, turn: Turn): Exact {
  const toCentre = heading + (turn === "right" ? 4 : -4);
  const moves: [number, number][] =
    spec.kind === "curve"
      ? [
          [toCentre, spec.radius * 2],
          [toCentre + turnOf(spec, turn), -spec.radius * 2],
        ]
      : [[heading, spec.length * 2]];
  const next = [...exact];
  for (const [direction, length] of moves) {
    const axis = normalizeHeading(direction);
    next[axis % 8] = (next[axis % 8] ?? 0) + (axis < 8 ? length : -length);
  }
  return next;
}
