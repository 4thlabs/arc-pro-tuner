import { buildProfile, CAR_COUNT, type CurveSettings, PROFILE_LENGTH } from "#libs/powerbase";
import type { ProfileRecord } from "#libs/storage";
import { CUSTOM_PRESET, isBuiltInPreset, PRESETS, userPresetName } from "#modules/tuning/helpers/presets.ts";

/** A throttle curve: its settings, and the 64 values sent to the powerbase (drawn by hand, they match no settings). */
export type Profile = CurveSettings & { values: number[] };

/** What the page keeps for a car. */
export type CarSettings = Profile & {
  /** Power cap, in percent. */
  power: number;
  /** Brake strength, 0..255. */
  brake: number;
  /** Speed of the car as a pace car, in percent. */
  paceSpeed: number;
  /** The preset the curve comes from: a built-in key, `user:<name>`, or `custom`. */
  preset: string;
};

/** The user's saved profiles, by name. */
export type UserPresets = Record<string, Profile>;

export const PROFILE_KEYS = ["deadzone", "start", "max", "curve"] as const satisfies readonly (keyof CurveSettings)[];

/** The limits of each setting, which the sliders and the checks of a loaded file share. */
export const LIMITS = {
  power: { min: 0, max: 100, step: 1 },
  brake: { min: 0, max: 255, step: 1 },
  paceSpeed: { min: 0, max: 100, step: 1 },
  deadzone: { min: 0, max: 20, step: 1 },
  start: { min: 0, max: 60, step: 1 },
  max: { min: 10, max: 100, step: 1 },
  curve: { min: 0.3, max: 3, step: 0.05 },
} as const;

const DEFAULTS = { power: 100, brake: 0, paceSpeed: 30, preset: "linear" } as const;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const toNumber = (value: unknown, fallback: number, { min, max }: { min: number; max: number }) =>
  Number.isFinite(Number(value)) ? clamp(Number(value), min, max) : fallback;

type Raw = Record<string, unknown>;
const asRaw = (raw: unknown): Raw => (raw && typeof raw === "object" ? (raw as Raw) : {});

/** The user's profiles as the storage keeps them: one record each, by name. */
export const profileRecords = (presets: UserPresets): ProfileRecord[] =>
  Object.entries(presets).map(([name, profile]) => ({ ...profile, name }));

/** The user's profiles of the storage's records, checked. */
export const presetsOf = (records: readonly ProfileRecord[]): UserPresets =>
  sanitizePresets(Object.fromEntries(records.map(({ name, ...profile }) => [name, profile])));

/** The profile of a built-in preset. */
export function presetProfile(key: keyof typeof PRESETS): Profile {
  const { deadzone, start, max, curve } = PRESETS[key];
  const settings = { deadzone, start, max, curve };
  return { ...settings, values: buildProfile(settings) };
}

/** Validates a profile coming from storage or an imported file. */
export function sanitizeProfile(input: unknown): Profile {
  const raw = asRaw(input);
  const base = PRESETS.linear;
  const settings = {
    deadzone: Math.round(toNumber(raw.deadzone, base.deadzone, LIMITS.deadzone)),
    start: Math.round(toNumber(raw.start, base.start, LIMITS.start)),
    max: Math.round(toNumber(raw.max, base.max, LIMITS.max)),
    curve: toNumber(raw.curve, base.curve, LIMITS.curve),
  };
  const values =
    Array.isArray(raw.values) && raw.values.length === PROFILE_LENGTH
      ? raw.values.map((v) => Math.round(toNumber(v, 0, { min: 0, max: 255 })))
      : buildProfile(settings);
  return { ...settings, values };
}

export function sanitizeCar(input: unknown): CarSettings {
  const raw = asRaw(input);
  return {
    ...sanitizeProfile(raw),
    power: Math.round(toNumber(raw.power, DEFAULTS.power, LIMITS.power)),
    brake: Math.round(toNumber(raw.brake, DEFAULTS.brake, LIMITS.brake)),
    paceSpeed: Math.round(toNumber(raw.paceSpeed, DEFAULTS.paceSpeed, LIMITS.paceSpeed)),
    preset: typeof raw.preset === "string" ? raw.preset : DEFAULTS.preset,
  };
}

/** The 6 cars of a file or of storage, or null when it does not hold 6. */
export function sanitizeCars(input: unknown): CarSettings[] | null {
  return Array.isArray(input) && input.length === CAR_COUNT ? input.map(sanitizeCar) : null;
}

export const defaultCars = (): CarSettings[] => Array.from({ length: CAR_COUNT }, () => sanitizeCar({}));

// Object.fromEntries defines own properties, so any name (even "__proto__") is kept.
export function sanitizePresets(input: unknown): UserPresets {
  if (!input || typeof input !== "object") return {};
  return Object.fromEntries(
    Object.entries(input)
      .map(([name, profile]): [string, unknown] => [String(name).trim().slice(0, 40), profile])
      .filter(([name]) => name)
      .map(([name, profile]) => [name, sanitizeProfile(profile)]),
  );
}

/** A preset that no longer exists (a deleted profile, an unknown key) becomes `custom`: the curve stays. */
export function knownPreset(preset: string, presets: UserPresets): string {
  const user = userPresetName(preset);
  if (user !== null) return Object.hasOwn(presets, user) ? preset : CUSTOM_PRESET;
  return isBuiltInPreset(preset) ? preset : CUSTOM_PRESET;
}
