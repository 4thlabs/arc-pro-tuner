import { useRef } from "react";
import { useEventLog } from "#modules/common/hooks/use-event-log.ts";
import { exportFileName, exportJson, parseExport } from "#modules/tuning/helpers/export-file.ts";
import { useTuning } from "#modules/tuning/hooks/use-tuning.ts";

/** Export the profiles and the 6 cars to a JSON file, and import one. */
export function TuningFileButtons() {
  const tuning = useTuning();
  const log = useEventLog();
  const input = useRef<HTMLInputElement>(null);

  const exportFile = () => {
    const { cars, presets } = tuning.state;
    const url = URL.createObjectURL(new Blob([exportJson(cars, presets)], { type: "application/json" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: exportFileName() });
    link.click();
    URL.revokeObjectURL(url);
  };

  const importFile = async (file: File) => {
    let imported: ReturnType<typeof parseExport>;
    try {
      imported = parseExport(await file.text());
    } catch (error) {
      log.add(`Import failed: ${messageOf(error)}`, "error");
      return;
    }
    tuning.importData(imported);
    log.add(`Import: ${Object.keys(imported.presets).length} profile(s)${imported.cars ? " and the settings of the 6 cars" : ""}`, "ok");
  };

  return (
    <>
      <button type="button" title="Download the profiles and settings as JSON" onClick={exportFile}>
        Export
      </button>
      <button type="button" title="Load an exported file" onClick={() => input.current?.click()}>
        Import
      </button>
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void importFile(file);
        }}
      />
    </>
  );
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
