import type { CurveSettings } from "#libs/powerbase";

/** The built-in curves. */
export const PRESETS = {
  linear: { label: "Linéaire (d'usine)", deadzone: 0, start: 0, max: 100, curve: 1 },
  soft: { label: "Doux", deadzone: 2, start: 5, max: 85, curve: 1.4 },
  verySoft: { label: "Très doux", deadzone: 3, start: 5, max: 70, curve: 1.8 },
  punchy: { label: "Nerveux", deadzone: 0, start: 10, max: 100, curve: 0.7 },
  beginner: { label: "Débutant", deadzone: 3, start: 5, max: 50, curve: 1.3 },
} satisfies Record<string, CurveSettings & { label: string }>;

export type BuiltInPreset = keyof typeof PRESETS;

/** The preset of a curve that matches none: changed by hand or drawn. */
export const CUSTOM_PRESET = "custom";
/** A user's saved profile is the preset `user:<name>`. */
export const USER_PRESET_PREFIX = "user:";

export const isBuiltInPreset = (key: string): key is BuiltInPreset => Object.hasOwn(PRESETS, key);

/** The name of a user's profile from its preset key, or null for any other preset. */
export const userPresetName = (key: string): string | null =>
  key.startsWith(USER_PRESET_PREFIX) ? key.slice(USER_PRESET_PREFIX.length) : null;
