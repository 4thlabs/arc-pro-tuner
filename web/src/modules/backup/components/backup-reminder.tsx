import { useState } from "react";
import { reminderOf, reminderText } from "#modules/backup/helpers/reminder.ts";
import { useBackupState, useExport } from "#modules/backup/hooks/use-backup.ts";

/** Reminds the user to export their data when the last export is old, or the browser may clear it. */
export function BackupReminder() {
  const loaded = useBackupState((state) => state.loaded);
  const hasData = useBackupState((state) => state.hasData);
  const lastExportAt = useBackupState((state) => state.lastExportAt);
  const persistence = useBackupState((state) => state.persistence);
  const exportData = useExport();
  // "Later" hides it until the next visit.
  const [dismissed, setDismissed] = useState(false);

  const reminder = reminderOf({ loaded, hasData, lastExportAt, persistence }, new Date());
  if (!reminder || dismissed) return null;

  return (
    <div className="backup-reminder" role="status">
      <span>{reminderText(reminder)}</span>
      <button type="button" onClick={() => void exportData()}>
        Export
      </button>
      <button type="button" onClick={() => setDismissed(true)}>
        Later
      </button>
    </div>
  );
}
