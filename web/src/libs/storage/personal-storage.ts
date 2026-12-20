import { Dexie, type EntityTable } from "dexie";
import {
  type CollectionCar,
  type Layout,
  recordCount,
  sanitizeSnapshot,
  type StorageSnapshot,
  type TrackPieceCount,
} from "./records.ts";

/** The database's name: one per origin, shared by the page's tabs. */
export const DATABASE_NAME = "arc-tuner";

/** A value kept beside the records, by key. */
type MetaEntry = { key: string; value: string };

const LAST_EXPORT_KEY = "lastExportAt";

// Typed by assertion rather than by subclassing Dexie: a subclass's declared fields would be reset after Dexie's
// constructor creates the tables (class fields are defined after `super`).
type Database = Dexie & {
  collection: EntityTable<CollectionCar, "carId">;
  trackPieces: EntityTable<TrackPieceCount, "ref">;
  layouts: EntityTable<Layout, "id">;
  meta: EntityTable<MetaEntry, "key">;
};

/** How an import treats the records already kept. */
export type RestoreMode = "merge" | "replace";

export type PersonalStorageOptions = {
  /** The database's name, `arc-tuner` unless given. */
  name?: string;
  /** The IndexedDB to use, the browser's unless given: tests give one of their own. */
  indexedDB?: IDBFactory;
  /** The `IDBKeyRange` that goes with `indexedDB`. */
  IDBKeyRange?: typeof IDBKeyRange;
};

/**
 * The user's personal data in the browser's IndexedDB: the collection, the track pieces owned, the layouts, and the
 * date of the last export. The page's areas go through it; none of them opens IndexedDB itself.
 */
export class PersonalStorage {
  readonly #db: Database;

  constructor({ name = DATABASE_NAME, indexedDB, IDBKeyRange }: PersonalStorageOptions = {}) {
    // Only the options given: Dexie takes the browser's IndexedDB when they are absent.
    const db = new Dexie(name, { ...(indexedDB && { indexedDB }), ...(IDBKeyRange && { IDBKeyRange }) }) as Database;
    // A change of the stores is a new version, never an edit of this one: Dexie upgrades the users' databases.
    db.version(1).stores({
      collection: "carId, status",
      trackPieces: "ref",
      layouts: "id, name",
      meta: "key",
    });
    this.#db = db;
  }

  /** Every record, for an export. */
  async snapshot(): Promise<StorageSnapshot> {
    const db = this.#db;
    return db.transaction("r", [db.collection, db.trackPieces, db.layouts], async () =>
      sanitizeSnapshot({
        collection: await db.collection.toArray(),
        trackPieces: await db.trackPieces.toArray(),
        layouts: await db.layouts.toArray(),
      }),
    );
  }

  /** The number of records kept. */
  async recordCount(): Promise<number> {
    const db = this.#db;
    const counts = await Promise.all([db.collection.count(), db.trackPieces.count(), db.layouts.count()]);
    return counts.reduce((sum, count) => sum + count, 0);
  }

  /**
   * Writes an imported snapshot, all or nothing. `merge` keeps the other records, and the snapshot's win on the same
   * key; `replace` keeps only the snapshot's. Returns the number of records written.
   */
  async restore(snapshot: StorageSnapshot, mode: RestoreMode): Promise<number> {
    const db = this.#db;
    const { collection, trackPieces, layouts } = sanitizeSnapshot(snapshot);
    await db.transaction("rw", [db.collection, db.trackPieces, db.layouts], async () => {
      if (mode === "replace") await Promise.all([db.collection.clear(), db.trackPieces.clear(), db.layouts.clear()]);
      await Promise.all([
        db.collection.bulkPut(collection),
        db.trackPieces.bulkPut(trackPieces),
        db.layouts.bulkPut(layouts),
      ]);
    });
    return recordCount({ collection, trackPieces, layouts });
  }

  /** When the user last exported their data, or null if never (or if the browser cleared it). */
  async lastExportAt(): Promise<Date | null> {
    const entry = await this.#db.meta.get(LAST_EXPORT_KEY);
    const date = entry ? new Date(entry.value) : null;
    return date && !Number.isNaN(date.getTime()) ? date : null;
  }

  /** Keeps the date of an export. */
  async setLastExportAt(date: Date): Promise<void> {
    await this.#db.meta.put({ key: LAST_EXPORT_KEY, value: date.toISOString() });
  }

  /** Closes the database: tests close theirs. */
  close() {
    this.#db.close();
  }
}
