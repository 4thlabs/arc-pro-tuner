// The user's data kept in IndexedDB, and the checks of what is read back: a file or an old database may hold anything.
// The collection (#16) and the track builder (#8) add their fields here, with a new database version.

/**
 * A throttle profile the user saved, by name (the built-in ones are in the code, never stored). Its curve's fields are
 * checked by the area that knows their limits (tuning): the storage only needs the name.
 */
export type ProfileRecord = { name: string; [field: string]: unknown };

/** A setting of the page, by key (the 6 cars, the race): its value is checked by the area that owns it. */
export type SettingRecord = { key: string; value: unknown };

/** Where a car of the collection stands for the user. */
export type CollectionStatus = "owned" | "wanted";

/** A car of the user's collection: it refers to the catalog by `carId`, which the catalog never changes. */
export type CollectionCar = {
  /** The catalog's id of the car, e.g. `scalextric-c4512`. Kept even when the catalog does not know it. */
  carId: string;
  status: CollectionStatus;
  note: string;
  /** When it last changed, ISO 8601. */
  updatedAt: string;
};

/** How many pieces of one track reference the user owns. */
export type TrackPieceCount = {
  /** The pieces catalog's reference, e.g. `C8205`. */
  ref: string;
  count: number;
};

/** A piece placed in a layout. */
export type PlacedPiece = {
  ref: string;
  x: number;
  y: number;
  /** Degrees. */
  rotation: number;
  /** A curve turning the other way. */
  flipped: boolean;
};

/** A saved track layout. */
export type Layout = {
  id: string;
  name: string;
  pieces: PlacedPiece[];
  /** The seed it was generated from, if it was. */
  seed?: string;
  /** When it last changed, ISO 8601. */
  updatedAt: string;
};

/** All the records of the storage at once: what an export holds, and what an import restores. */
export type StorageSnapshot = {
  profiles: ProfileRecord[];
  settings: SettingRecord[];
  collection: CollectionCar[];
  trackPieces: TrackPieceCount[];
  layouts: Layout[];
};

/** A snapshot with no record. */
export const emptySnapshot = (): StorageSnapshot => ({
  profiles: [],
  settings: [],
  collection: [],
  trackPieces: [],
  layouts: [],
});

/** The number of the user's records of a snapshot: the collection, the track pieces, the layouts. */
export const recordCount = ({ collection, trackPieces, layouts }: StorageSnapshot) =>
  collection.length + trackPieces.length + layouts.length;

type Raw = Record<string, unknown>;
const asRaw = (input: unknown): Raw | null => (input && typeof input === "object" ? (input as Raw) : null);
const text = (value: unknown, fallback = "") => (typeof value === "string" ? value : fallback);
const finite = (value: unknown, fallback = 0) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

/** The valid records of `input`, in order; any other entry is dropped. */
function recordsOf<T>(input: unknown, read: (raw: Raw) => T | null): T[] {
  if (!Array.isArray(input)) return [];
  return input.flatMap((entry) => {
    const raw = asRaw(entry);
    const record = raw ? read(raw) : null;
    return record ? [record] : [];
  });
}

function readProfile(raw: Raw): ProfileRecord | null {
  const name = text(raw.name).trim().slice(0, 40);
  return name ? { ...raw, name } : null;
}

function readSetting(raw: Raw): SettingRecord | null {
  const key = text(raw.key).trim();
  return key && "value" in raw ? { key, value: raw.value } : null;
}

function readCollectionCar(raw: Raw): CollectionCar | null {
  const carId = text(raw.carId).trim();
  if (!carId || (raw.status !== "owned" && raw.status !== "wanted")) return null;
  return { carId, status: raw.status, note: text(raw.note), updatedAt: text(raw.updatedAt) };
}

function readTrackPieceCount(raw: Raw): TrackPieceCount | null {
  const ref = text(raw.ref).trim();
  const count = Math.round(finite(raw.count, -1));
  return ref && count >= 0 ? { ref, count } : null;
}

function readPlacedPiece(raw: Raw): PlacedPiece | null {
  const ref = text(raw.ref).trim();
  if (!ref) return null;
  return { ref, x: finite(raw.x), y: finite(raw.y), rotation: finite(raw.rotation), flipped: raw.flipped === true };
}

function readLayout(raw: Raw): Layout | null {
  const id = text(raw.id).trim();
  if (!id) return null;
  const layout: Layout = {
    id,
    name: text(raw.name),
    pieces: recordsOf(raw.pieces, readPlacedPiece),
    updatedAt: text(raw.updatedAt),
  };
  // `seed` is absent rather than undefined (exactOptionalPropertyTypes).
  return typeof raw.seed === "string" ? { ...layout, seed: raw.seed } : layout;
}

/** The last record of each key wins, as it would in the database. */
function lastByKey<T>(records: T[], key: (record: T) => string): T[] {
  return [...new Map(records.map((record) => [key(record), record])).values()];
}

/** Validates a snapshot read from a file or the database: what is not a valid record is dropped. */
export function sanitizeSnapshot(input: unknown): StorageSnapshot {
  const raw = asRaw(input) ?? {};
  return {
    profiles: lastByKey(recordsOf(raw.profiles, readProfile), (profile) => profile.name),
    settings: lastByKey(recordsOf(raw.settings, readSetting), (setting) => setting.key),
    collection: lastByKey(recordsOf(raw.collection, readCollectionCar), (car) => car.carId),
    trackPieces: lastByKey(recordsOf(raw.trackPieces, readTrackPieceCount), (piece) => piece.ref),
    layouts: lastByKey(recordsOf(raw.layouts, readLayout), (layout) => layout.id),
  };
}
