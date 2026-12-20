import type { ReactNode } from "react";
import { useDraft } from "#modules/common/hooks/use-draft.ts";

type SliderRowProps = {
  label: ReactNode;
  value: number;
  limits: { min: number; max: number; step: number };
  format?: (value: number) => string;
  /** Writes the value: the slider shows it until written. */
  onChange: (value: number) => Promise<unknown>;
  title?: string;
};

/** A label, a slider and its value: the value moved shows while the storage writes it. */
export function SliderRow({ label, value, limits, format = String, onChange, title }: SliderRowProps) {
  const draft = useDraft(value);
  return (
    <div className="row">
      {typeof label === "string" ? <label>{label}</label> : label}
      <input
        type="range"
        min={limits.min}
        max={limits.max}
        step={limits.step}
        value={draft.shown}
        title={title}
        onChange={(event) => {
          const next = Number(event.target.value);
          draft.edit(next, onChange(next));
        }}
        onBlur={draft.done}
      />
      <output>{format(draft.shown)}</output>
    </div>
  );
}

export const percent = (value: number) => `${value} %`;
