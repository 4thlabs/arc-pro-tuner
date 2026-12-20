import { Dexie, type EntityTable, liveQuery, type Transaction } from "dexie";
import { browserPersistence, type Persistence } from "./persistence.ts";
import {
  type CollectionCar,
  type Layout,
  type ProfileRecord,
  recordCount,
  type SettingRecord,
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
  profiles: EntityTable<ProfileRecord, "name">;
  settings: EntityTable<SettingRecord, "key">;
  collection: EntityTable<CollectionCar, "carId">;
  trackPieces: EntityTable<TrackPieceCount, "ref">;
  layouts: EntityTable<Layout, "id">;
  meta: EntityTable<MetaEntry, "key">;
};

/** The tables a replacing import empties first, when the snapshot has them. Settings are never emptied. */
const REPLACEABLE = ["profiles", "collection", "trackPieces", "layouts"] as const;

/** What a change made with `update` reads and writes, in one transaction. */
export type StorageWriter = Pick<
  PersonalStorage,
  "profiles" | "setting" | "putProfile" | "deleteProfile" | "putSetting"
>;

/** How an import treats the records already kept. */
export type RestoreMode = "merge" | "replace";

export type PersonalStorageOptions = {
  /** The database's name, `arc-tuner` unless given. */
  name?: string;
  /** The IndexedDB to use, the browser's unless given: tests give one of their own. */
  indexedDB?: IDBFactory;
  /** The `IDBKeyRange` that goes with `indexedDB`. */
  IDBKeyRange?: typeof IDBKeyRange;
  /** The browser's persistent storage, `navigator.storage` unless given. */
  persistence?: Persistence;
};

/**
 * The user's data in the browser's IndexedDB: the profiles they saved, the page's settings, the collection, the track
 * pieces owned, the layouts, and the date of the last export. The page's areas go through it; none of them opens
 * IndexedDB itself. It is the only copy of the data: the page's areas write their changes to it, and `watch` what
 * they show, which comes back from it whoever changed it: this tab, an import, or another tab.
 *
 * Once it keeps something of the user's, it asks the browser, once a visit, not to clear it.
 */
export class PersonalStorage {
  readonly #db: Database;
  readonly #persistence: Persistence;
  #protected = false;

  constructor({ name = DATABASE_NAME, indexedDB, IDBKeyRange, persistence }: PersonalStorageOptions = {}) {
    this.#persistence = persistence ?? browserPersistence();
    // Only the options given: Dexie takes the browser's IndexedDB when they are absent.
    const db = new Dexie(name, { ...(indexedDB && { indexedDB }), ...(IDBKeyRange && { IDBKeyRange }) }) as Database;
    // A change of the stores is a new version, never an edit of this one: Dexie upgrades the users' databases.
    db.version(1).stores({
      profiles: "name",
      settings: "key",
      collection: "carId, status",
      trackPieces: "ref",
      layouts: "id, name",
      meta: "key",
    });
    this.#db = db;
  }

  /**
   * Calls `listener` with what `read` reads, now and each time it changes, until the returned function is called.
   * `read` reads through this storage's methods, and nothing else: they are what is watched.
   */
  watch<T>(read: () => Promise<T>, listener: (value: T) => void, onError: (error: unknown) => void): () => void {
    let failed = false;
    let stopped = false;
    const fail = (error: unknown) => {
      if (failed || stopped) return;
      failed = true;
      onError(error);
    };
    const subscription = liveQuery(read).subscribe({ next: listener, error: fail });
    // A database that cannot be opened leaves liveQuery waiting, without a word: opening it says why.
    this.#db.open().catch(fail);
    return () => {
      stopped = true;
      subscription.unsubscribe();
    };
  }

  /**
   * Reads and writes the profiles and settings in one transaction: a change made from what is kept, never from an
   * older copy. `change` only awaits the writer's methods; what it returns (what it read last, say) is what `update`
   * resolves to, once written.
   */
  async update<T>(change: (writer: StorageWriter) => Promise<T>): Promise<T> {
    const db = this.#db;
    const result = await db.transaction("rw", [db.profiles, db.settings], (transaction) =>
      change(writerOf(transaction)),
    );
    this.#protect();
    return result;
  }

  /** The profiles, unchecked: their fields are the tuning area's to check. */
  profiles(): Promise<ProfileRecord[]> {
    return this.#db.profiles.toArray();
  }

  /** Saves a profile, replacing one of the same name. */
  async putProfile(profile: ProfileRecord): Promise<void> {
    await this.#db.profiles.put(profile);
    this.#protect();
  }

  async deleteProfile(name: string): Promise<void> {
    await this.#db.profiles.delete(name);
  }

  /** The value of a setting, unchecked, or undefined if it was never saved. */
  async setting(key: string): Promise<unknown> {
    return (await this.#db.settings.get(key))?.value;
  }

  async putSetting(key: string, value: unknown): Promise<void> {
    await this.#db.settings.put({ key, value });
    this.#protect();
  }

  /** Every record, for an export. */
  async snapshot(): Promise<StorageSnapshot> {
    const db = this.#db;
    return db.transaction("r", [db.profiles, db.settings, db.collection, db.trackPieces, db.layouts], async () =>
      sanitizeSnapshot({
        profiles: await db.profiles.toArray(),
        settings: await db.settings.toArray(),
        collection: await db.collection.toArray(),
        trackPieces: await db.trackPieces.toArray(),
        layouts: await db.layouts.toArray(),
      }),
    );
  }

  /** The number of the user's records: the collection, the track pieces, the layouts. */
  async recordCount(): Promise<number> {
    const db = this.#db;
    const counts = await Promise.all([db.collection.count(), db.trackPieces.count(), db.layouts.count()]);
    return counts.reduce((sum, count) => sum + count, 0);
  }

  /**
   * Writes an imported snapshot, all or nothing. `merge` keeps the other records, and the snapshot's win on the same
   * key; `replace` keeps only the snapshot's, in the tables the snapshot has: a file with no layouts leaves them. The
   * settings the snapshot has replace those kept, in both modes; the others stay. Returns the number of the user's
   * records written.
   */
  async restore(snapshot: Partial<StorageSnapshot>, mode: RestoreMode): Promise<number> {
    const db = this.#db;
    const { profiles, settings, collection, trackPieces, layouts } = sanitizeSnapshot(snapshot);
    const tables = [db.profiles, db.settings, db.collection, db.trackPieces, db.layouts];
    const replaced = REPLACEABLE.filter((name) => Object.hasOwn(snapshot, name)).map((name) => db[name]);
    await db.transaction("rw", tables, async () => {
      if (mode === "replace") await Promise.all(replaced.map((table) => table.clear()));
      await Promise.all([
        db.profiles.bulkPut(profiles),
        db.settings.bulkPut(settings),
        db.collection.bulkPut(collection),
        db.trackPieces.bulkPut(trackPieces),
        db.layouts.bulkPut(layouts),
      ]);
    });
    this.#protect();
    return recordCount({ profiles, settings, collection, trackPieces, layouts });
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

  /**
   * Asks the browser to keep the data if it may clear it, once a visit. Never awaited by a write: Firefox asks the
   * user, who may never answer.
   */
  #protect() {
    if (this.#protected) return;
    this.#protected = true;
    const persistence = this.#persistence;
    void (async () => {
      if ((await persistence.state()) === "best-effort") await persistence.request();
    })().catch(() => {
      // The browser refused: the data stays, the export is the backup.
    });
  }
}

/**
 * The writer of a transaction: each call goes to it by name. Dexie would find it by itself only through the async
 * functions it can follow, and a change may call its own: a call it lost would run outside, and the transaction
 * would end before the change does.
 */
function writerOf(transaction: Transaction): StorageWriter {
  const profiles = transaction.table<ProfileRecord, string>("profiles");
  const settings = transaction.table<SettingRecord, string>("settings");
  return {
    profiles: () => profiles.toArray(),
    setting: async (key) => (await settings.get(key))?.value,
    putProfile: async (profile) => {
      await profiles.put(profile);
    },
    deleteProfile: (name) => profiles.delete(name),
    putSetting: async (key, value) => {
      await settings.put({ key, value });
    },
  };
}
