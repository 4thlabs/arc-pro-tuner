import {
  emptySnapshot,
  type PersonalStorage,
  type RestoreMode,
  recordCount,
  type SettingRecord,
  type StorageSnapshot,
} from "#libs/storage";
import { type ExportData, exportFileName, exportJson, type UserRecords } from "#modules/backup/helpers/export-file.ts";
import type { EventLog } from "#modules/common/api/event-log.ts";
import { RACE_SETTING } from "#modules/race/api/race-controller.ts";
import { CARS_SETTING } from "#modules/tuning/api/tuning-store.ts";
import { defaultCars, presetsOf, profileRecords, sanitizeCars } from "#modules/tuning/helpers/car-settings.ts";

export type BackupOptions = { appVersion: string };

/**
 * The backup of the user's data: the export of everything the storage keeps to one file, and its import, which the
 * page's areas show as soon as it is written.
 */
export class BackupController {
  readonly #storage: PersonalStorage;
  readonly #log: EventLog;
  readonly #appVersion: string;

  constructor(storage: PersonalStorage, log: EventLog, { appVersion }: BackupOptions) {
    this.#storage = storage;
    this.#log = log;
    this.#appVersion = appVersion;
  }

  /** The file of an export of all the user's data, as the storage keeps it. Throws if the storage cannot be read. */
  async createExport(now = new Date()): Promise<File> {
    const kept = await this.#storage.snapshot();
    const setting = (key: string) => kept.settings.find((entry) => entry.key === key)?.value;
    const data: ExportData = {
      presets: presetsOf(kept.profiles),
      cars: sanitizeCars(setting(CARS_SETTING)) ?? defaultCars(),
      race: setting(RACE_SETTING),
      records: { collection: kept.collection, trackPieces: kept.trackPieces, layouts: kept.layouts },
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
   * changed. A file with no cars, race settings or records leaves those as they are, even when replacing.
   */
  async importData(data: ExportData, mode: RestoreMode) {
    try {
      await this.#storage.restore(snapshotOf(data), mode);
    } catch (error) {
      this.#log.add(`Import failed: ${messageOf(error)}`, "error");
      return;
    }
    this.#log.add(`Import (${mode}): ${importSummary(data)}`, "ok");
  }
}

/** What an import writes: the profiles always, the settings and the records the file has. */
function snapshotOf({ presets, cars, race, records }: ExportData): Partial<StorageSnapshot> {
  const settings: SettingRecord[] = [];
  if (cars) settings.push({ key: CARS_SETTING, value: cars });
  if (race !== undefined) settings.push({ key: RACE_SETTING, value: race });
  // Only the three tables the file has, by name: whatever else `records` holds must not replace the profiles or the
  // settings, and a table the file does not have must not be emptied.
  const kept: Partial<UserRecords> = {};
  if (records?.collection) kept.collection = records.collection;
  if (records?.trackPieces) kept.trackPieces = records.trackPieces;
  if (records?.layouts) kept.layouts = records.layouts;
  return { profiles: profileRecords(presets), settings, ...kept };
}

function importSummary({ presets, cars, race, records }: ExportData): string {
  const parts = [`${Object.keys(presets).length} profile(s)`];
  if (cars) parts.push("the settings of the 6 cars");
  if (race !== undefined) parts.push("the race settings");
  const count = records ? recordCount({ ...emptySnapshot(), ...records }) : 0;
  if (count > 0) parts.push(`${count} record(s)`);
  return parts.join(", ");
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
