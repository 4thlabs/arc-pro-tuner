import { PROFILE_LENGTH } from "./protocol.ts";

/** The settings a throttle curve is built from. */
export type CurveSettings = {
  /** Notches that give no power. */
  deadzone: number;
  /** Output at the first notch past the dead zone, in percent. */
  start: number;
  /** Output at full trigger, in percent. */
  max: number;
  /** Exponent: 1 linear, > 1 softer start, < 1 more aggressive. */
  curve: number;
};

/** Builds a 64-value profile (0..255) from the curve settings. */
export function buildProfile({ deadzone, start, max, curve }: CurveSettings): number[] {
  const top = PROFILE_LENGTH - 1;
  const low = Math.min(start, max);
  const values = [];
  for (let i = 0; i < PROFILE_LENGTH; i++) {
    if (i < deadzone) {
      values.push(0);
      continue;
    }
    const x = deadzone >= top ? 1 : (i - deadzone) / (top - deadzone);
    const percent = low + (max - low) * x ** curve;
    values.push(Math.round(percent * 2.55));
  }
  return values;
}

