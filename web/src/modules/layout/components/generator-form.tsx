import { type FormEvent, type MouseEvent, useState } from "react";
import { MAX_SEED, randomSeed } from "#libs/layout";
import { GENERATOR_LIMITS, type GeneratorParams } from "#modules/layout/helpers/generator-params.ts";

type GeneratorFormProps = {
  /** The parameters the form starts with. */
  initial: GeneratorParams;
  onGenerate: (params: GeneratorParams) => void;
};

/** The generator's parameters: the table, the number of pieces, the style and the seed. */
export function GeneratorForm({ initial, onGenerate }: GeneratorFormProps) {
  const [params, setParams] = useState(initial);
  const set = (change: Partial<GeneratorParams>) => setParams((current) => ({ ...current, ...change }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onGenerate(params);
  };

  // Not a submit button: the form's checks are asked for here.
  const another = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.currentTarget.form?.reportValidity() === false) return;
    const next = { ...params, seed: randomSeed() };
    setParams(next);
    onGenerate(next);
  };

  const number = (key: keyof typeof GENERATOR_LIMITS, label: string) => (
    <label>
      {label}
      <input
        type="number"
        required
        min={GENERATOR_LIMITS[key].min}
        max={GENERATOR_LIMITS[key].max}
        value={params[key]}
        onChange={(event) => set({ [key]: Number(event.target.value) })}
      />
    </label>
  );

  return (
    <form className="generator" onSubmit={submit}>
      <div className="fields">
        {number("width", "Table width (cm)")}
        {number("depth", "Table depth (cm)")}
        {number("pieces", "Pieces, at most")}
        <label>
          Seed
          <input
            type="number"
            required
            min={0}
            max={MAX_SEED}
            value={params.seed}
            onChange={(event) => set({ seed: Number(event.target.value) })}
          />
        </label>
      </div>
      <div className="segmented">
        {(["fast", "technical"] as const).map((style) => (
          <button
            key={style}
            type="button"
            className={params.style === style ? "on" : undefined}
            aria-pressed={params.style === style}
            onClick={() => set({ style })}
          >
            {style === "fast" ? "Fast" : "Technical"}
          </button>
        ))}
      </div>
      <div className="actions">
        <button type="submit">Generate from the seed</button>
        <button type="button" className="primary" onClick={another}>
          Random layout
        </button>
      </div>
    </form>
  );
}
