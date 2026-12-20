import { type FormEvent, useState } from "react";
import { IconButton } from "#modules/common/components/icon-button.tsx";
import { CUSTOM_PRESET, PRESETS, USER_PRESET_PREFIX, userPresetName } from "#modules/tuning/helpers/presets.ts";
import { useRemoveProfile, useSaveProfile } from "#modules/tuning/hooks/use-profiles.ts";
import { useTuning, useTuningState } from "#modules/tuning/hooks/use-tuning.ts";

const NAME_MAX = 40;

type Mode = "idle" | "saving" | "deleting";

/**
 * The car's preset: the list, then a button to save the curve under a name and, for a saved profile, one to remove it.
 * The name and the confirmation are asked in the row itself.
 */
export function PresetRow({ carId }: { carId: number }) {
  const tuning = useTuning();
  const preset = useTuningState((state) => state.cars[carId - 1]?.preset ?? CUSTOM_PRESET);
  const save = useSaveProfile();
  const remove = useRemoveProfile();
  const [mode, setMode] = useState<Mode>("idle");
  const [name, setName] = useState("");
  const savedName = userPresetName(preset);

  const trimmed = name.trim();
  const replaces = trimmed !== "" && tuning.wouldReplace(trimmed, carId);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (trimmed) save.mutate({ carId, name: trimmed }, { onSuccess: () => setMode("idle") });
  };

  if (mode === "saving") {
    return (
      <form className="preset" onSubmit={submit}>
        <label htmlFor={`preset-name-${carId}`}>Nom</label>
        <input
          id={`preset-name-${carId}`}
          type="text"
          placeholder="Nom du profil"
          maxLength={NAME_MAX}
          value={name}
          autoFocus
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => event.key === "Escape" && setMode("idle")}
        />
        <button type="submit" className={replaces ? "danger" : "go"} disabled={!trimmed || save.isPending}>
          {replaces ? "Remplacer" : "OK"}
        </button>
        <IconButton label="Annuler" icon="close" onClick={() => setMode("idle")} />
      </form>
    );
  }

  if (mode === "deleting" && savedName !== null) {
    return (
      <div className="preset">
        <span className="confirm">Supprimer « {savedName} » ?</span>
        <button
          type="button"
          className="danger"
          disabled={remove.isPending}
          onClick={() => remove.mutate(savedName, { onSuccess: () => setMode("idle") })}
        >
          Supprimer
        </button>
        <IconButton label="Annuler" icon="close" onClick={() => setMode("idle")} />
      </div>
    );
  }

  return (
    <div className="preset">
      <label htmlFor={`preset-${carId}`}>Préréglage</label>
      <PresetOptions id={`preset-${carId}`} value={preset} onChange={(next) => tuning.applyPreset(carId, next)} />
      <IconButton
        label="Enregistrer le profil"
        icon="save"
        onClick={() => {
          setName(savedName ?? "");
          setMode("saving");
        }}
      />
      {savedName !== null && (
        <IconButton label={`Supprimer « ${savedName} »`} icon="trash" onClick={() => setMode("deleting")} />
      )}
    </div>
  );
}

/** The built-in presets, then the user's saved profiles, then « Personnalisé ». */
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
        <optgroup label="Mes profils">
          {names.map((name) => (
            <option key={name} value={USER_PRESET_PREFIX + name}>
              {name}
            </option>
          ))}
        </optgroup>
      )}
      <option value={CUSTOM_PRESET}>Personnalisé</option>
    </select>
  );
}
