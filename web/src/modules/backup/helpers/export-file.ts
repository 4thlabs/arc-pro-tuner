import { sanitizeSnapshot, type StorageSnapshot } from "#libs/storage";
import {
  type CarSettings,
  sanitizeCars,
  sanitizePresets,
  type UserPresets,
} from "#modules/tuning/helpers/car-settings.ts";

const EXPORT_FORMAT = "arc-tuner";

/** The version this page writes. 1 held the profiles and the 6 cars; 2 adds the records of `#libs/storage`. */
export const EXPORT_VERSION = 2;

/** What an export holds: all the user's data, so that one file backs everything up. */
export type ExportData = {
  presets: UserPresets;
  /** The settings of the 6 cars; null when the file has none. */
  cars: CarSettings[] | null;
  /**
   * The records of the personal storage; null when the file holds none (version 1, or an export made while the
   * storage could not be read): an import then leaves the records kept as they are, even when replacing.
   */
  records: StorageSnapshot | null;
};

/** The JSON of an export. */
export function exportJson({ presets, cars, records }: ExportData, appVersion: string, now = new Date()): string {
  return JSON.stringify(
    {
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      exportedAt: now.toISOString(),
      app: appVersion,
      presets,
      cars,
      ...(records ?? {}),
    },
    null,
    2,
  );
}

const RECORD_KEYS = ["collection", "trackPieces", "layouts"] as const satisfies readonly (keyof StorageSnapshot)[];

/** The export's file name, dated. */
export const exportFileName = (now = new Date()) => `arc-tuner-${now.toISOString().slice(0, 10)}.json`;

/** Reads an export file of any version up to this page's. Throws when it is no export, or a newer one. */
export function parseExport(text: string): ExportData {
  const data: unknown = JSON.parse(text);
  if (!data || typeof data !== "object" || (data as { format?: unknown }).format !== EXPORT_FORMAT) {
    throw new Error("not an ARC Pro Tuner export");
  }
  const raw = data as { version?: unknown; presets?: unknown; cars?: unknown };
  // The first page's files had no version.
  const version = raw.version ?? 1;
  if (typeof version !== "number" || version > EXPORT_VERSION) {
    throw new Error("made by a newer version of the app: update the page first");
  }
  return {
    presets: sanitizePresets(raw.presets),
    cars: sanitizeCars(raw.cars),
    records: version >= 2 && RECORD_KEYS.some((key) => Object.hasOwn(data, key)) ? sanitizeSnapshot(data) : null,
  };
}
