import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { useEventLog } from "#modules/common/hooks/use-event-log.ts";
import { profilesQuery, saveProfile } from "#modules/tuning/api/profiles.ts";
import { exportFileName, exportJson, parseExport } from "#modules/tuning/helpers/export-file.ts";
import { useTuning } from "#modules/tuning/hooks/use-tuning.ts";

/** Export the profiles and the 6 cars to a JSON file, and import one: its profiles are saved on the server. */
export function TuningFileButtons() {
  const tuning = useTuning();
  const log = useEventLog();
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  // Without the server's profiles, the file would hold none of them and look complete all the same.
  const { isSuccess: profilesLoaded } = useQuery(profilesQuery());

  const exportFile = () => {
    const { cars, presets } = tuning.state;
    const url = URL.createObjectURL(new Blob([exportJson(cars, presets)], { type: "application/json" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: exportFileName() });
    link.click();
    URL.revokeObjectURL(url);
  };

  const importFile = async (file: File) => {
    try {
      const imported = parseExport(await file.text());
      // The profiles go to the server first: a file it refuses changes nothing.
      await Promise.all(Object.entries(imported.presets).map(([name, profile]) => saveProfile(name, profile)));
      tuning.importData(imported);
      void queryClient.invalidateQueries({ queryKey: profilesQuery().queryKey });
      const count = Object.keys(imported.presets).length;
      log.add(`Import : ${count} profil(s)${imported.cars ? " et réglages des 6 voitures" : ""}`, "ok");
    } catch (error) {
      log.add(`Import impossible : ${error instanceof Error ? error.message : String(error)}`, "error");
    }
  };

  return (
    <>
      <button
        type="button"
        disabled={!profilesLoaded}
        title={profilesLoaded ? "Télécharger les profils et réglages en JSON" : "En attente des profils du serveur"}
        onClick={exportFile}
      >
        Exporter
      </button>
      <button type="button" title="Charger un fichier exporté" onClick={() => input.current?.click()}>
        Importer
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
