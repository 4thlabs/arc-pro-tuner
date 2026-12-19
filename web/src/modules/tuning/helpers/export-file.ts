import {
  type CarSettings,
  sanitizeCars,
  sanitizePresets,
  type UserPresets,
} from "#modules/tuning/helpers/car-settings.ts";

const EXPORT_FORMAT = "arc-tuner";
const EXPORT_VERSION = 1;

/** The JSON of an export: the user's profiles and the 6 cars. */
export function exportJson(cars: readonly CarSettings[], presets: UserPresets, now = new Date()): string {
  return JSON.stringify(
    { format: EXPORT_FORMAT, version: EXPORT_VERSION, exportedAt: now.toISOString(), presets, cars },
    null,
    2,
  );
}

export const exportFileName = (now = new Date()) => `arc-tuner-${now.toISOString().slice(0, 10)}.json`;

/** Reads an export file: its validated profiles, and its 6 cars if it has them. Throws when it is no export. */
export function parseExport(text: string): { presets: UserPresets; cars: CarSettings[] | null } {
  const data: unknown = JSON.parse(text);
  if (!data || typeof data !== "object" || (data as { format?: unknown }).format !== EXPORT_FORMAT) {
    throw new Error("ce n'est pas un export ARC Pro Tuner");
  }
  const { presets, cars } = data as { presets?: unknown; cars?: unknown };
  return { presets: sanitizePresets(presets), cars: sanitizeCars(cars) };
}
