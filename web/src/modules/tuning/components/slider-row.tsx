import type { ReactNode } from "react";

type SliderRowProps = {
  label: ReactNode;
  value: number;
  limits: { min: number; max: number; step: number };
  format?: (value: number) => string;
  onChange: (value: number) => void;
  title?: string;
};

/** A label, a slider and its value. */
export function SliderRow({ label, value, limits, format = String, onChange, title }: SliderRowProps) {
  return (
    <div className="row">
      {typeof label === "string" ? <label>{label}</label> : label}
      <input
        type="range"
        min={limits.min}
        max={limits.max}
        step={limits.step}
        value={value}
        title={title}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <output>{format(value)}</output>
    </div>
  );
}

export const percent = (value: number) => `${value} %`;
