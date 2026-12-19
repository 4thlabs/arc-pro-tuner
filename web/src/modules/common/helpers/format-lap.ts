import { TICKS_PER_SECOND } from "#libs/powerbase";

/** A lap in ticks as seconds, `6.42 s`, or `—` when there is none. */
export const formatLap = (ticks: number | null | undefined): string =>
  ticks == null ? "—" : `${(ticks / TICKS_PER_SECOND).toFixed(2)} s`;
