import { useRef, useState } from "react";
import { type ExportData, parseExport } from "#modules/backup/helpers/export-file.ts";
import { useBackup, useExport } from "#modules/backup/hooks/use-backup.ts";
import { useEventLog } from "#modules/common/hooks/use-event-log.ts";

/** Export all the user's data to a file, and import one: merged with the data kept, or replacing it. */
export function BackupButtons() {
  const backup = useBackup();
  const exportData = useExport();
  const log = useEventLog();
  const input = useRef<HTMLInputElement>(null);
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
    if (!pending) return;
    setPending(null);
    void backup.importData(pending.data, mode);
  };

  return (
    <>
      <button type="button" title="Save all your data to a file" onClick={() => void exportData()}>
        Export
      </button>
      <button type="button" title="Load an exported file" onClick={() => input.current?.click()}>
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
          <button type="button" title="Keep your data, and add the file's" onClick={() => importPending("merge")}>
            Merge
          </button>
          <button
            type="button"
            title="Remove your data, and keep only the file's"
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
