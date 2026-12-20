import type { PersistenceState } from "#libs/storage";

/** After this many days without an export, the page reminds the user to export. */
export const EXPORT_REMINDER_DAYS = 14;

const DAY_MS = 24 * 60 * 60 * 1000;

/** What the reminder says: the days since the last export (null: never), and whether the browser may clear the data. */
export type Reminder = { daysSinceExport: number | null; unprotected: boolean };

/**
 * The reminder to show, or null. Only once the storage was read (`loaded`), when there is data to lose, and when the
 * last export is old (or never was), or the browser may clear the data.
 */
export function reminderOf(
  {
    loaded,
    hasData,
    lastExportAt,
    persistence,
  }: { loaded: boolean; hasData: boolean; lastExportAt: Date | null; persistence: PersistenceState | null },
  now: Date,
): Reminder | null {
  if (!loaded || !hasData) return null;
  const days = lastExportAt ? Math.floor((now.getTime() - lastExportAt.getTime()) / DAY_MS) : null;
  // An export dated in the future was made with the clock ahead: its date says nothing, so an export is due.
  const exportDue = days === null || days < 0 || days >= EXPORT_REMINDER_DAYS;
  const daysSinceExport = days === null ? null : Math.max(0, days);
  // Unsupported counts as unprotected: nothing says the browser will keep the data.
  const unprotected = persistence !== null && persistence !== "persisted";
  if (!exportDue && !unprotected) return null;
  return { daysSinceExport, unprotected };
}

/** The reminder as a sentence. */
export function reminderText({ daysSinceExport, unprotected }: Reminder): string {
  const last =
    daysSinceExport === null
      ? "never exported"
      : daysSinceExport === 0
        ? "last exported today"
        : `last exported ${daysSinceExport} day${daysSinceExport === 1 ? "" : "s"} ago`;
  return unprotected
    ? `Your data is only in this browser, which may clear it (${last}). Install the app, and export now and then.`
    : `Your data is only in this browser (${last}): export it to back it up.`;
}
