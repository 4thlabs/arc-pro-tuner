import { type FormEvent, useState } from "react";
import { IconButton } from "#modules/common/components/icon-button.tsx";
import { useEventLog } from "#modules/common/hooks/use-event-log.ts";
import { CUSTOM_PRESET, PRESETS, USER_PRESET_PREFIX, userPresetName } from "#modules/tuning/helpers/presets.ts";
import { useTuning, useTuningState } from "#modules/tuning/hooks/use-tuning.ts";

const NAME_MAX = 40;

type Mode = "idle" | "saving" | "deleting";

/**
 * The car's preset: the list, then a button to save the curve under a name and, for a saved profile, one to remove it.
 * The name and the confirmation are asked in the row itself.
 */
export function PresetRow({ carId }: { carId: number }) {
  const tuning = useTuning();
  const log = useEventLog();
  const preset = useTuningState((state) => state.cars[carId - 1]?.preset ?? CUSTOM_PRESET);
  const [mode, setMode] = useState<Mode>("idle");
  const [name, setName] = useState("");
  const savedName = userPresetName(preset);

  const trimmed = name.trim();
  const replaces = trimmed !== "" && tuning.wouldReplace(trimmed, carId);

  // Said once written: the store logs a profile it could not write.
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!trimmed) return;
    setMode("idle");
    if (await tuning.savePreset(carId, trimmed)) log.add(`Profile “${trimmed}” saved`, "ok");
  };

  const remove = async (name: string) => {
    setMode("idle");
    if (await tuning.deletePreset(name)) log.add(`Profile “${name}” removed`);
  };

  if (mode === "saving") {
    return (
      <form className="preset" onSubmit={submit}>
        <label htmlFor={`preset-name-${carId}`}>Name</label>
        <input
          id={`preset-name-${carId}`}
          type="text"
          placeholder="Profile name"
          maxLength={NAME_MAX}
          value={name}
          autoFocus
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => event.key === "Escape" && setMode("idle")}
        />
        <button type="submit" className={replaces ? "danger" : "go"} disabled={!trimmed}>
          {replaces ? "Replace" : "OK"}
        </button>
        <IconButton label="Cancel" icon="close" onClick={() => setMode("idle")} />
      </form>
    );
  }

  if (mode === "deleting" && savedName !== null) {
    return (
      <div className="preset">
        <span className="confirm">Remove “{savedName}”?</span>
        <button type="button" className="danger" onClick={() => remove(savedName)}>
          Remove
        </button>
        <IconButton label="Cancel" icon="close" onClick={() => setMode("idle")} />
      </div>
    );
  }

  return (
    <div className="preset">
      <label htmlFor={`preset-${carId}`}>Preset</label>
      <PresetOptions id={`preset-${carId}`} value={preset} onChange={(next) => tuning.applyPreset(carId, next)} />
      <IconButton
        label="Save the profile"
        icon="save"
        onClick={() => {
          setName(savedName ?? "");
          setMode("saving");
        }}
      />
      {savedName !== null && (
        <IconButton label={`Remove “${savedName}”`} icon="trash" onClick={() => setMode("deleting")} />
      )}
    </div>
  );
}

/** The built-in presets, then the user's saved profiles, then “Custom”. */
function PresetOptions({ id, value, onChange }: { id: string; value: string; onChange: (preset: string) => void }) {
  const presets = useTuningState((state) => state.presets);
  const names = Object.keys(presets).sort();

  return (
    <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
      {Object.entries(PRESETS).map(([key, preset]) => (
        <option key={key} value={key}>
          {preset.label}
        </option>
      ))}
      {names.length > 0 && (
        <optgroup label="My profiles">
          {names.map((name) => (
            <option key={name} value={USER_PRESET_PREFIX + name}>
              {name}
            </option>
          ))}
        </optgroup>
      )}
      <option value={CUSTOM_PRESET}>Custom</option>
    </select>
  );
}
