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
  /** The next pass starts a new lap: no lap is measured to it. */
  #fresh = false;
  #laps: number[] = [];

  /** The laps, in ticks, oldest first. A new array after each change. */
  get laps(): readonly number[] {
    return this.#laps;
  }

  /**
   * A new pass from a Slot packet's finish times. Returns null if nothing changed. `measured` tells whether the time from
   * the previous pass to this one, on the powerbase clock, makes a lap: when it does not, this pass starts a new lap.
   */
  pass(finish: readonly [number, number], measured: (from: number, to: number) => boolean = () => true): LapPass | null {
    const time = Math.max(...finish);
    if (!time || time === this.#lastPass) return null;
    const lane = finish[0] === time ? 1 : 2;
    const previous = this.#lastPass;
    const fresh = this.#fresh;
    this.#lastPass = time;
    this.#fresh = false;
    // First pass seen, a restart, or the powerbase clock restarted: no previous pass to measure from.
    if (previous === null || fresh || time < previous || !measured(previous, time)) return { time, lane, lap: null };
    const lap = time - previous;
    this.#laps = [...this.#laps, lap];
    return { time, lane, lap };
  }

  /**
   * The next pass starts a new lap, after a reconnection or a change of the power. The last pass is still known, so that
   * Slot telling it again is not taken for a new one.
   */
  restart() {
    this.#fresh = true;
  }

  clear() {
    this.restart();
    this.#laps = [];
  }
}
