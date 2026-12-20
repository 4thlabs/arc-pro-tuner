import {
  type PersonalStorage,
  type RestoreMode,
  recordCount,
  type SettingRecord,
  type StorageSnapshot,
} from "#libs/storage";
import { type ExportData, exportFileName, exportJson, type UserRecords } from "#modules/backup/helpers/export-file.ts";
import type { EventLog } from "#modules/common/api/event-log.ts";
import { RACE_SETTING } from "#modules/race/api/race-controller.ts";
import { CARS_SETTING, type TuningStore } from "#modules/tuning/api/tuning-store.ts";
import { presetsOf, profileRecords, sanitizeCars } from "#modules/tuning/helpers/car-settings.ts";

export type BackupOptions = {
  appVersion: string;
  /** Loads the page again, once an import is written: it then starts from what the storage keeps. */
  reload: () => void;
};

/**
 * The backup of the user's data: the export of everything to one file, and its import. The storage is the only copy
 * of the data: the export reads it, and the import writes it and loads the page again, which reads it.
 */
export class BackupController {
  readonly #tuning: TuningStore;
  readonly #storage: PersonalStorage;
  readonly #log: EventLog;
  readonly #appVersion: string;
  readonly #reload: () => void;

  constructor(tuning: TuningStore, storage: PersonalStorage, log: EventLog, { appVersion, reload }: BackupOptions) {
    this.#tuning = tuning;
    this.#storage = storage;
    this.#log = log;
    this.#appVersion = appVersion;
    this.#reload = reload;
  }

  /**
   * The file of an export of all the user's data, as the storage keeps it. If the storage cannot be read, the file
   * holds the profiles and the cars of the page.
   */
  async createExport(now = new Date()): Promise<File> {
    let kept: StorageSnapshot | null = null;
    try {
      kept = await this.#storage.snapshot();
    } catch (error) {
      this.#log.add(`Records not exported, only the profiles and cars: ${messageOf(error)}`, "error");
    }
    const setting = (key: string) => kept?.settings.find((entry) => entry.key === key)?.value;
    const { presets, cars } = this.#tuning.state;
    const data: ExportData = {
      presets: kept ? presetsOf(kept.profiles) : presets,
      cars: (kept && sanitizeCars(setting(CARS_SETTING))) ?? [...cars],
      race: setting(RACE_SETTING),
      records: kept && { collection: kept.collection, trackPieces: kept.trackPieces, layouts: kept.layouts },
    };
    return new File([exportJson(data, this.#appVersion, now)], exportFileName(now), { type: "application/json" });
  }

  /** The user saved an export: its date is kept. */
  async exported(now = new Date()) {
    try {
      await this.#storage.setLastExportAt(now);
    } catch (error) {
      this.#log.add(`Export date not kept: ${messageOf(error)}`, "error");
    }
    this.#log.add("Export saved", "ok");
  }

  /**
   * Imports a parsed file, merged with the data kept or replacing it, all in one transaction: if it fails, nothing
   * changed. A file with no records, or no race settings, leaves those as they are, even when replacing. Once
   * written, the page loads again.
   */
  async importData(data: ExportData, mode: RestoreMode) {
    try {
      await this.#storage.restore(snapshotOf(data), mode);
    } catch (error) {
      this.#log.add(`Import failed: ${messageOf(error)}`, "error");
      return;
    }
    this.#log.add(`Import (${mode}): ${importSummary(data)}`, "ok");
    this.#reload();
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
