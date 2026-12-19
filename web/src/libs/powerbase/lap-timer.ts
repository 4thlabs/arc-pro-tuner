/**
 * A pass on the finish line: its time on the powerbase clock and its lane, in ticks, and the lap it closes (null when
 * there is no previous pass).
 */
export type LapPass = { time: number; lane: 1 | 2; lap: number | null };

/**
 * Lap times of one car. Slot gives the time of the last pass on each lane: a lap is the gap between two successive
 * passes, whatever the lane.
 */
export class LapTimer {
  #lastPass: number | null = null;
  #laps: number[] = [];

  /** The laps, in ticks, oldest first. A new array after each change. */
  get laps(): readonly number[] {
    return this.#laps;
  }

  /** A new pass from a Slot packet's finish times. Returns null if nothing changed. */
  pass(finish: readonly [number, number]): LapPass | null {
    const time = Math.max(...finish);
    if (!time || time === this.#lastPass) return null;
    const lane = finish[0] === time ? 1 : 2;
    const previous = this.#lastPass;
    this.#lastPass = time;
    // First pass seen, or the powerbase clock restarted: no previous pass to measure from.
    if (previous === null || time < previous) return { time, lane, lap: null };
    const lap = time - previous;
    this.#laps = [...this.#laps, lap];
    return { time, lane, lap };
  }

  /** Forget the last pass, so the next one starts a new lap (after a reconnection). */
  restart() {
    this.#lastPass = null;
  }

  clear() {
    this.restart();
    this.#laps = [];
  }
}
