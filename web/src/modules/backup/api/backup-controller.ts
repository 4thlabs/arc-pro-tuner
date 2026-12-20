import {
  browserPersistence,
  type Persistence,
  type PersistenceState,
  type PersonalStorage,
  type RestoreMode,
  recordCount,
} from "#libs/storage";
import { Store } from "#libs/store";
import type { EventLog } from "#modules/common/api/event-log.ts";
import { type ExportData, exportFileName, exportJson } from "#modules/backup/helpers/export-file.ts";
import type { TuningStore } from "#modules/tuning/api/tuning-store.ts";

export type BackupState = {
  /** Whether the browser may clear the data; null until read. */
  persistence: PersistenceState | null;
  lastExportAt: Date | null;
  /** Whether the user has anything to lose: a profile, a tuned car, a record. */
  hasData: boolean;
};

/**
 * The backup of the user's data: the export of everything to one file, its import, the date of the last export, and
 * the browser's persistent storage, asked for once there is data to keep.
 */
export class BackupController extends Store<BackupState> {
  readonly #tuning: TuningStore;
  readonly #storage: PersonalStorage;
  readonly #log: EventLog;
  readonly #persistence: Persistence;
  readonly #appVersion: string;
  #records = 0;
  #requested = false;

  constructor(
    tuning: TuningStore,
    storage: PersonalStorage,
    log: EventLog,
    { persistence = browserPersistence(), appVersion }: { persistence?: Persistence; appVersion: string },
  ) {
    super({ persistence: null, lastExportAt: null, hasData: tuning.hasData() });
    this.#tuning = tuning;
    this.#storage = storage;
    this.#log = log;
    this.#persistence = persistence;
    this.#appVersion = appVersion;
  }

  /** Reads what the storage keeps, and asks for persistence if there is data. */
  async start() {
    try {
      const [lastExportAt, records, persistence] = await Promise.all([
        this.#storage.lastExportAt(),
        this.#storage.recordCount(),
        this.#persistence.state(),
      ]);
      this.#records = records;
      this.setState({ persistence, lastExportAt, hasData: this.#hasData() });
    } catch (error) {
      this.#log.add(`Storage unavailable: ${messageOf(error)}`, "error");
      return;
    }
    await this.#protect();
  }

  /** The settings changed: there may be data to keep now. */
  tuningChanged() {
    const hasData = this.#hasData();
    if (hasData === this.state.hasData) return;
    this.setState({ ...this.state, hasData });
    void this.#protect();
  }

  /** The file of an export of all the user's data. */
  async createExport(now = new Date()): Promise<File> {
    const { presets, cars } = this.#tuning.state;
    const data: ExportData = { presets, cars: [...cars], records: await this.#storage.snapshot() };
    return new File([exportJson(data, this.#appVersion, now)], exportFileName(now), { type: "application/json" });
  }

  /** The user saved an export: its date is kept, and the reminder waits again. */
  async exported(now = new Date()) {
    try {
      await this.#storage.setLastExportAt(now);
    } catch (error) {
      this.#log.add(`Export date not kept: ${messageOf(error)}`, "error");
    }
    this.setState({ ...this.state, lastExportAt: now });
    this.#log.add("Export saved", "ok");
  }

  /** Imports a parsed file, merged with the data kept or replacing it. */
  async importData(data: ExportData, mode: RestoreMode) {
    let written: number;
    try {
      written = await this.#storage.restore(data.records, mode);
      this.#records = mode === "replace" ? written : await this.#storage.recordCount();
    } catch (error) {
      this.#log.add(`Import failed: ${messageOf(error)}`, "error");
      return;
    }
    // The records first: if they cannot be written, the profiles stay as they were.
    this.#tuning.importData(data, mode);
    this.setState({ ...this.state, hasData: this.#hasData() });
    this.#log.add(`Import (${mode}): ${importSummary(data)}`, "ok");
    await this.#protect();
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

function importSummary({ presets, cars, records }: ExportData): string {
  const parts = [`${Object.keys(presets).length} profile(s)`];
  if (cars) parts.push("the settings of the 6 cars");
  const count = recordCount(records);
  if (count > 0) parts.push(`${count} record(s)`);
  return parts.join(", ");
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
