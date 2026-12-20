/**
 * When each red light comes on, then green, in ms on the page's clock (`performance.now()`): decided at once when the
 * countdown starts, so that the lights do not drift and their sounds can be set on the audio clock ahead of them.
 */
export type LightsPlan = readonly number[];

/** `total` lights `gapMs` apart from `firstAt`, then green `holdMs` after the last: `total + 1` times. */
export const planLights = (firstAt: number, total: number, gapMs: number, holdMs: number): LightsPlan => [
  ...Array.from({ length: total }, (_, i) => firstAt + i * gapMs),
  firstAt + (total - 1) * gapMs + holdMs,
];
