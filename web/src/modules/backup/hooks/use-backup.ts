import { createContext, use } from "react";
import type { BackupController, BackupState } from "#modules/backup/api/backup-controller.ts";
import { saveFile } from "#modules/backup/helpers/save-file.ts";
import { useEventLog } from "#modules/common/hooks/use-event-log.ts";
import { useStore } from "#modules/common/hooks/use-store.ts";

export const BackupContext = createContext<BackupController | null>(null);

/** The page's backup controller, which `AppProviders` provides. */
export function useBackup(): BackupController {
  const backup = use(BackupContext);
  if (!backup) throw new Error("useBackup outside AppProviders");
  return backup;
}

/** A piece of the backup state, read again when it changes. */
export function useBackupState<S>(select: (state: BackupState) => S): S {
  return useStore(useBackup(), select);
}

/** Exports all the user's data to a file: shared on a phone, downloaded elsewhere. */
export function useExport(): () => Promise<void> {
  const backup = useBackup();
  const log = useEventLog();
  return async () => {
    try {
      const file = await backup.createExport();
      if ((await saveFile(file)) === "saved") await backup.exported();
    } catch (error) {
      log.add(`Export failed: ${error instanceof Error ? error.message : String(error)}`, "error");
    }
  };
}
