import {
  checkLayout,
  type FreeEnd,
  type GeneratorOptions,
  generateLayout,
  type LaidPiece,
  middleOf,
  nearestFreeEnd,
  normalizeHeading,
  pieceOf,
  type PlacedPiece,
  type Point,
  placementFrom,
  resolvePieces,
  snapPlacement,
  type Turn,
} from "#libs/layout";
import { Store } from "#libs/store";
import type { EventLog } from "#modules/common/api/event-log.ts";

/** How near a free end a piece must be dropped to join it, in mm. */
export const SNAP_REACH = 120;
/** How far below a closed layout a piece added with no free end goes, in mm. */
const ASIDE = 400;

/** The layout being edited, and what the editor knows of it. */
export type LayoutEditorState = {
  pieces: readonly PlacedPiece[];
  /** The id of the selected piece. */
  selected: string | null;
  /** The name the layout was loaded or saved under; empty for a new one. */
  name: string;
  /**
   * The seed the layout on the table was generated from, while it is as generated: a change to its pieces, another
   * layout loaded, or a clear, forgets it.
   */
  seed: number | null;
  /**
   * All the generator was given for the layout on the table, while it is as generated: what a link must hold, and the
   * pieces owned, to give the same layout again. Null for a layout built by hand or loaded.
   */
  generated: GeneratorOptions | null;
  /** A new value each time a whole layout comes in (loaded, generated, cleared): the view frames it again. */
  revision: number;
};

/** A layout to load: a saved one, or a generated one. */
export type LayoutToLoad = { name: string; pieces: readonly LaidPiece[]; seed?: number };

/**
 * The layout being edited: pieces added, moved, turned, flipped and removed, a layout loaded or generated. A piece
 * added or dropped near a free end joins it.
 */
export class LayoutEditor extends Store<LayoutEditorState> {
  readonly #log: EventLog;
  #nextId = 1;

  constructor(log: EventLog) {
    super({ pieces: [], selected: null, name: "", seed: null, generated: null, revision: 0 });
    this.#log = log;
  }

  /** The pieces as they are saved: without the editor's ids. */
  laidPieces(): LaidPiece[] {
    return this.state.pieces.map(({ id: _id, ...piece }) => piece);
  }

  /**
   * Adds a piece of `ref`. Dropped at `at`, it joins the free end nearest to it, if near enough, or lies there. With no
   * point, it goes on from the selected piece, or from the last one.
   */
  add(ref: string, at?: Point) {
    if (!pieceOf(ref)) return;
    const freeEnds = checkLayout(this.state.pieces).freeEnds;
    const end = at ? nearestFreeEnd(freeEnds, at, SNAP_REACH) : this.#nextEnd(freeEnds);
    const pose = end ? placementFrom(end.pose, "right") : (at ?? this.#aside());
    const piece: PlacedPiece = { id: this.#newId(), ref, turn: "right", heading: 0, ...pose };
    this.#setPieces([...this.state.pieces, piece], piece.id);
  }

  select(id: string | null) {
    if (id !== this.state.selected) this.setState({ ...this.state, selected: id });
  }

  /** Moves piece `id` to start at `point`, as it is dragged: it joins nothing until dropped. */
  moveTo(id: string, point: Point) {
    this.#update(id, (piece) => ({ ...piece, x: point.x, y: point.y }));
  }

  /** Piece `id` is dropped: one of its ends joins a free end near it, if there is one. */
  drop(id: string) {
    const piece = resolvePieces(this.state.pieces.filter((other) => other.id === id))[0];
    if (!piece) return;
    const freeEnds = checkLayout(this.state.pieces.filter((other) => other.id !== id)).freeEnds;
    const placement = snapPlacement(piece, freeEnds, SNAP_REACH);
    if (placement) this.#update(id, (other) => ({ ...other, ...placement }));
  }

  /** Turns the selected piece by 22.5° (`by` steps, clockwise), around its middle. */
  rotate(by = 1) {
    const id = this.state.selected;
    if (id === null) return;
    this.#update(id, (piece) => {
      const [resolved] = resolvePieces([piece]);
      if (!resolved) return piece;
      const middle = middleOf(resolved);
      const heading = normalizeHeading(piece.heading + by);
      const turned = middleOf({ ...resolved, x: 0, y: 0, heading });
      return { ...piece, heading, x: middle.x - turned.x, y: middle.y - turned.y };
    });
  }

  /** Makes the selected curve turn the other way, from the same start. */
  flip() {
    const id = this.state.selected;
    if (id === null || pieceOf(this.state.pieces.find((piece) => piece.id === id)?.ref ?? "")?.kind !== "curve") return;
    this.#update(id, (piece) => ({ ...piece, turn: opposite(piece.turn) }));
  }

  /** Removes the selected piece. */
  remove() {
    const id = this.state.selected;
    if (id === null) return;
    this.#setPieces(this.state.pieces.filter((piece) => piece.id !== id), null);
  }

  /** Starts a new, empty layout. */
  clear() {
    this.setState({ pieces: [], selected: null, name: "", seed: null, generated: null, revision: this.state.revision + 1 });
  }

  /** Loads a layout. The pieces the catalog does not know are left out, and said so. */
  load({ name, pieces, seed }: LayoutToLoad) {
    const known = pieces.filter((piece) => pieceOf(piece.ref));
    const unknown = pieces.length - known.length;
    if (unknown > 0) this.#log.add(`Layout “${name}”: ${unknown} unknown pieces left out`, "error");
    this.setState({
      pieces: known.map((piece) => ({ ...piece, id: this.#newId() })),
      selected: null,
      name,
      seed: seed ?? null,
      generated: null,
      revision: this.state.revision + 1,
    });
  }

  /** The layout was saved under `name`. */
  saved(name: string) {
    this.setState({ ...this.state, name });
  }

  /** Generates a layout and loads it; says in the log what came out. Returns whether one did. */
  generate(options: GeneratorOptions): boolean {
    const result = generateLayout(options);
    if ("failure" in result) {
      this.#log.add(
        result.failure === "no-powerbase"
          ? "No layout: add the powerbase to the pieces owned"
          : `No layout from seed ${options.seed}: try more pieces, a larger table or another seed`,
        "error",
      );
      return false;
    }
    this.load({ name: "", pieces: result.pieces, seed: options.seed });
    this.setState({ ...this.state, generated: options });
    this.#log.add(`Layout generated from seed ${options.seed}: ${result.pieces.length} pieces`, "ok");
    return true;
  }

  /** Where a piece goes on from: the selected piece's free end, or the last piece's. */
  #nextEnd(freeEnds: readonly FreeEnd[]): FreeEnd | null {
    const from = this.state.selected ?? this.state.pieces.at(-1)?.id;
    const own = freeEnds.filter((end) => end.pieceId === from);
    return own.find((end) => end.end === 1) ?? own[0] ?? freeEnds.at(-1) ?? null;
  }

  /** Where a piece goes when no free end is left: below the layout. */
  #aside(): Point {
    if (this.state.pieces.length === 0) return { x: 0, y: 0 };
    return { x: 0, y: Math.max(...this.state.pieces.map((piece) => piece.y)) + ASIDE };
  }

  #update(id: string, change: (piece: PlacedPiece) => PlacedPiece) {
    this.#setPieces(
      this.state.pieces.map((piece) => (piece.id === id ? change(piece) : piece)),
      this.state.selected,
    );
  }

  /** The layout's pieces changed by hand: it is no longer the one its seed generates. */
  #setPieces(pieces: readonly PlacedPiece[], selected: string | null) {
    this.setState({ ...this.state, pieces, selected, seed: null, generated: null });
  }

  #newId(): string {
    return `p${this.#nextId++}`;
  }
}

function opposite(turn: Turn): Turn {
  return turn === "right" ? "left" : "right";
}
