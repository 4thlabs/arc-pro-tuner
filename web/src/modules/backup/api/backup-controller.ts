import {
  browserPersistence,
  type Persistence,
  type PersistenceState,
  type PersonalStorage,
  type RestoreMode,
  recordCount,
  type SettingRecord,
  type StorageSnapshot,
} from "#libs/storage";
import { Store } from "#libs/store";
import { type ExportData, exportFileName, exportJson, type UserRecords } from "#modules/backup/helpers/export-file.ts";
import type { EventLog } from "#modules/common/api/event-log.ts";
import { RACE_SETTING } from "#modules/race/api/race-controller.ts";
import { CARS_SETTING, type TuningStore } from "#modules/tuning/api/tuning-store.ts";
import { profileRecords } from "#modules/tuning/helpers/car-settings.ts";

export type BackupState = {
  /** Whether the browser may clear the data; null until read. */
  persistence: PersistenceState | null;
  lastExportAt: Date | null;
  /** Whether the user has anything to lose: a profile, a tuned car, a record. */
  hasData: boolean;
};

export type BackupOptions = {
  appVersion: string;
  /** The browser's persistent storage, `navigator.storage` unless given. */
  persistence?: Persistence;
  /** Called once an import is written, for the page to take what it wrote. */
  imported?: () => Promise<void>;
};

/**
 * The backup of the user's data: the export of everything to one file, its import, the date of the last export, and
 * the browser's persistent storage, asked for once there is data to keep. If the storage cannot be read, the export
 * still holds the profiles and the cars of the page.
 */
export class BackupController extends Store<BackupState> {
  readonly #tuning: TuningStore;
  readonly #storage: PersonalStorage;
  readonly #log: EventLog;
  readonly #persistence: Persistence;
  readonly #appVersion: string;
  readonly #imported: () => Promise<void>;
  #records = 0;
  #requested = false;
  /** The read of the storage at start: an export or an import waits for it, so that it cannot undo theirs. */
  #started: Promise<void> = Promise.resolve();

  constructor(
    tuning: TuningStore,
    storage: PersonalStorage,
    log: EventLog,
    { appVersion, persistence = browserPersistence(), imported = async () => {} }: BackupOptions,
  ) {
    super({ persistence: null, lastExportAt: null, hasData: tuning.hasData() });
    this.#tuning = tuning;
    this.#storage = storage;
    this.#log = log;
    this.#persistence = persistence;
    this.#appVersion = appVersion;
    this.#imported = imported;
  }

  /**
   * Reads what the storage keeps, then asks for persistence if there is data. An export or an import waits for the
   * read, never for the request: Firefox asks the user, who may never answer.
   */
  start(): Promise<void> {
    this.#started = this.#read();
    void this.#started.then(() => this.#protect());
    return this.#started;
  }

  async #read() {
    try {
      const [lastExportAt, records, persistence] = await Promise.all([
        this.#storage.lastExportAt(),
        this.#storage.recordCount(),
        this.#persistence.state(),
      ]);
      this.#records = records;
      this.setState({ persistence, lastExportAt, hasData: this.#hasData() });
    } catch {
      // The page logged it when it read the settings.
    }
  }

  /** The settings changed: there may be data to keep now. */
  tuningChanged() {
    const hasData = this.#hasData();
    if (hasData === this.state.hasData) return;
    this.setState({ ...this.state, hasData });
    void this.#protect();
  }

  /**
   * The file of an export of all the user's data. The profiles and the cars are the page's (what the storage keeps,
   * as this tab last wrote it); the race's settings and the records are read from the storage.
   */
  async createExport(now = new Date()): Promise<File> {
    await this.#started;
    const { presets, cars } = this.#tuning.state;
    let kept: StorageSnapshot | null = null;
    try {
      kept = await this.#storage.snapshot();
    } catch (error) {
      this.#log.add(`Records not exported, only the profiles and cars: ${messageOf(error)}`, "error");
    }
    const data: ExportData = {
      presets,
      cars: [...cars],
      race: kept?.settings.find((setting) => setting.key === RACE_SETTING)?.value,
      records: kept && { collection: kept.collection, trackPieces: kept.trackPieces, layouts: kept.layouts },
    };
    return new File([exportJson(data, this.#appVersion, now)], exportFileName(now), { type: "application/json" });
  }

  /** The user saved an export: its date is kept. */
  async exported(now = new Date()) {
    await this.#started;
    try {
      await this.#storage.setLastExportAt(now);
    } catch (error) {
      this.#log.add(`Export date not kept: ${messageOf(error)}`, "error");
    }
    this.setState({ ...this.state, lastExportAt: now });
    this.#log.add("Export saved", "ok");
  }

  /**
   * Imports a parsed file, merged with the data kept or replacing it, all in one transaction: if it fails, nothing
   * changed. A file with no records, or no race settings, leaves those as they are, even when replacing.
   */
  async importData(data: ExportData, mode: RestoreMode) {
    await this.#started;
    try {
      await this.#storage.restore(snapshotOf(data), mode);
      this.#records = await this.#storage.recordCount();
      await this.#imported();
    } catch (error) {
      this.#log.add(`Import failed: ${messageOf(error)}`, "error");
      return;
    }
    this.setState({ ...this.state, hasData: this.#hasData() });
    this.#log.add(`Import (${mode}): ${importSummary(data)}`, "ok");
    void this.#protect();
  }

  #hasData() {
    return this.#tuning.hasData() || this.#records > 0;
  }

  /** Asks the browser, once a visit, to keep the data, when there is some and it may clear it. */
  async #protect() {
    if (this.#requested || !this.state.hasData || this.state.persistence !== "best-effort") return;
    this.#requested = true;
    const persistence = await this.#persistence.request();
    this.setState({ ...this.state, persistence });
  }
}

/** What an import writes: the profiles always, the settings and the records the file has. */
function snapshotOf({ presets, cars, race, records }: ExportData): Partial<StorageSnapshot> {
  const settings: SettingRecord[] = [];
  if (cars) settings.push({ key: CARS_SETTING, value: cars });
  if (race !== undefined) settings.push({ key: RACE_SETTING, value: race });
  // Only the three tables, by name: whatever else `records` holds must not replace the profiles or the settings.
  const kept: Partial<UserRecords> = records
    ? { collection: records.collection, trackPieces: records.trackPieces, layouts: records.layouts }
    : {};
  return { profiles: profileRecords(presets), settings, ...kept };
}

function importSummary({ presets, cars, race, records }: ExportData): string {
  const parts = [`${Object.keys(presets).length} profile(s)`];
  if (cars) parts.push("the settings of the 6 cars");
  if (race !== undefined) parts.push("the race settings");
  const count = records ? recordCount({ profiles: [], settings: [], ...records }) : 0;
  if (count > 0) parts.push(`${count} record(s)`);
  return parts.join(", ");
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
