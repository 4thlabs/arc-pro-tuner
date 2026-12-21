import { type LaidPiece, MAX_SEED, normalizeHeading } from "#libs/layout";

/** How many pieces of each reference the user owns. A reference the catalog does not know is kept as it is. */
export type Inventory = Readonly<Record<string, number>>;

/** A layout the user saved, and the seed it was generated from, if it was. */
export type SavedLayout = {
  id: string;
  name: string;
  pieces: readonly LaidPiece[];
  seed?: number;
  /** When it was saved, as an ISO date. */
  saved: string;
};

/** The longest name of a layout. */
export const LAYOUT_NAME_MAX = 40;
/** The most pieces of one reference: more is a typing slip. */
export const COUNT_MAX = 999;
/** The most pieces in a layout that storage gives back: more is not a layout this page saved. */
const PIECES_MAX = 2000;

/** The inventory read back from storage: whole counts from 0 to `COUNT_MAX`, under any reference. */
export function sanitizeInventory(raw: unknown): Record<string, number> {
  if (!isRecord(raw)) return {};
  const inventory: Record<string, number> = {};
  for (const [ref, count] of Object.entries(raw)) {
    if (typeof count === "number" && Number.isFinite(count)) inventory[ref] = clampCount(count);
  }
  return inventory;
}

/** A count brought to a whole number from 0 to `COUNT_MAX`. */
export function clampCount(count: number): number {
  return Number.isFinite(count) ? Math.min(COUNT_MAX, Math.max(0, Math.floor(count))) : 0;
}

/** The saved layouts read back from storage: those that are not layouts are left out. */
export function sanitizeLayouts(raw: unknown): SavedLayout[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry): SavedLayout[] => {
    if (!isRecord(entry) || typeof entry.id !== "string" || typeof entry.name !== "string") return [];
    if (!Array.isArray(entry.pieces) || entry.pieces.length > PIECES_MAX) return [];
    const name = entry.name.trim().slice(0, LAYOUT_NAME_MAX);
    if (!name) return [];
    const layout: SavedLayout = {
      id: entry.id,
      name,
      pieces: entry.pieces.flatMap(sanitizePiece),
      saved: typeof entry.saved === "string" ? entry.saved : new Date(0).toISOString(),
    };
    return [isSeed(entry.seed) ? { ...layout, seed: entry.seed } : layout];
  });
}

/** Whether `value` is a seed: a whole number from 0 to `MAX_SEED`. */
export function isSeed(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_SEED;
}

function sanitizePiece(raw: unknown): LaidPiece[] {
  if (!isRecord(raw) || typeof raw.ref !== "string") return [];
  const { x, y, heading } = raw;
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(heading)) return [];
  return [{ ref: raw.ref, x, y, heading: normalizeHeading(Math.round(heading)), turn: raw.turn === "left" ? "left" : "right" }];
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
