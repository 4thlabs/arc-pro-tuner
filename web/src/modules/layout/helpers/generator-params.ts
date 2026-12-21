import type { GeneratorOptions, GeneratorStyle } from "#libs/layout";
import { type Inventory, isSeed } from "#modules/layout/helpers/layout-records.ts";

/** What the user sets to generate a layout: the table is in centimetres, as people measure one. */
export type GeneratorParams = {
  seed: number;
  pieces: number;
  /** The table's width and depth, in cm. */
  width: number;
  depth: number;
  style: GeneratorStyle;
};

/** The page's URL, to share a generated layout: each parameter only if it is valid. */
export type GeneratorSearch = Partial<GeneratorParams>;

/** The bounds of each number the user sets: the table in cm. */
export const GENERATOR_LIMITS = {
  pieces: { min: 6, max: 200 },
  width: { min: 50, max: 2000 },
  depth: { min: 50, max: 2000 },
} as const;

/** A table of 3 m by 1.8 m, and a layout of up to 20 pieces. */
export const DEFAULT_PARAMS: Omit<GeneratorParams, "seed"> = { pieces: 20, width: 300, depth: 180, style: "fast" };

/** The generator's parameters found in the URL's search, raw: what is not valid is left out. */
export function searchOf(raw: Record<string, unknown>): GeneratorSearch {
  const search: GeneratorSearch = {};
  const seed = Number(raw.seed);
  if (raw.seed !== undefined && isSeed(seed)) search.seed = seed;
  for (const key of ["pieces", "width", "depth"] as const) {
    const value = Number(raw[key]);
    const { min, max } = GENERATOR_LIMITS[key];
    if (raw[key] !== undefined && Number.isInteger(value) && value >= min && value <= max) search[key] = value;
  }
  if (raw.style === "fast" || raw.style === "technical") search.style = raw.style;
  return search;
}

/** The options of the generator, from the parameters and the pieces owned. */
export function generatorOptions(params: GeneratorParams, inventory: Inventory): GeneratorOptions {
  return {
    inventory,
    pieces: params.pieces,
    table: { width: params.width * 10, depth: params.depth * 10 },
    style: params.style,
    seed: params.seed,
  };
}
