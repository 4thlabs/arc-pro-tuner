import { useRef, useState } from "react";
import { type ExportData, parseExport } from "#modules/backup/helpers/export-file.ts";
import { useBackup, useExport } from "#modules/backup/hooks/use-backup.ts";
import { useEventLog } from "#modules/common/hooks/use-event-log.ts";
import { useRaceState } from "#modules/race/hooks/use-race.ts";

/**
 * Export all the user's data to a file, and import one: merged with the data kept, or replacing it. An import loads
 * the page again: not during a race.
 */
export function BackupButtons() {
  const backup = useBackup();
  const exportData = useExport();
  const log = useEventLog();
  const input = useRef<HTMLInputElement>(null);
  const racing = useRaceState(({ phase }) => phase !== "setup" && phase !== "finished");
  const notNow = racing ? "Not during a race: the import loads the page again" : undefined;
  // A file read and checked, waiting for the user to say how to import it.
  const [pending, setPending] = useState<{ name: string; data: ExportData } | null>(null);

  const readFile = async (file: File) => {
    try {
      setPending({ name: file.name, data: parseExport(await file.text()) });
    } catch (error) {
      log.add(`Import failed: ${error instanceof Error ? error.message : String(error)}`, "error");
    }
  };

  const importPending = (mode: "merge" | "replace") => {
    if (!pending || racing) return;
    setPending(null);
    void backup.importData(pending.data, mode);
  };

  return (
    <>
      <button type="button" title="Save all your data to a file" onClick={() => void exportData()}>
        Export
      </button>
      <button
        type="button"
        title={notNow ?? "Load an exported file"}
        disabled={racing}
        onClick={() => input.current?.click()}
      >
        Import
      </button>
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        aria-label="Exported file"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void readFile(file);
        }}
      />
      {pending && (
        <div className="import-choice" role="group" aria-label={`Import ${pending.name}`}>
          <span>Import {pending.name}:</span>
          <button
            type="button"
            title={notNow ?? "Keep your data, and add the file's"}
            disabled={racing}
            onClick={() => importPending("merge")}
          >
            Merge
          </button>
          <button
            type="button"
            title={notNow ?? "Remove your data, and keep only the file's"}
            disabled={racing}
            onClick={() => importPending("replace")}
          >
            Replace
          </button>
          <button type="button" onClick={() => setPending(null)}>
            Cancel
          </button>
        </div>
      )}
    </>
  );
}
