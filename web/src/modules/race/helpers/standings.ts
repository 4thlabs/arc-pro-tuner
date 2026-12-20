import type { RaceCar } from "#modules/race/api/race-controller.ts";

/** How far a car is from the leader: in laps, or in ticks on the same lap. */
export type Gap = { laps: number } | { ticks: number };

export type Standing = {
  carId: number;
  laps: number;
  lastLap: number | null;
  bestLap: number | null;
  /** Null for the leader, and for a car that has not crossed the line yet. */
  gap: Gap | null;
  finished: boolean;
};

const lapTimes = (passes: readonly number[]) => passes.slice(1).map((time, i) => time - (passes[i] ?? time));

/**
 * The cars that race, the leader first: the most laps, then the first to have done them. A car that has not crossed
 * the line yet is last.
 */
export function standings(cars: readonly RaceCar[], racing: readonly boolean[]): Standing[] {
  const ranked = cars
    .map((car, i) => ({ car, carId: i + 1 }))
    .filter(({ carId }) => racing[carId - 1])
    .sort((a, b) => {
      const byLaps = b.car.passes.length - a.car.passes.length;
      if (byLaps !== 0) return byLaps;
      const byTime = (a.car.passes.at(-1) ?? Infinity) - (b.car.passes.at(-1) ?? Infinity);
      return byTime || a.carId - b.carId;
    });

  const leader = ranked[0]?.car;
  return ranked.map(({ car, carId }, position) => {
    const laps = lapTimes(car.passes);
    const count = laps.length;
    let gap: Gap | null = null;
    const last = car.passes.at(-1);
    if (position > 0 && leader && last !== undefined) {
      const behind = leader.passes.length - car.passes.length;
      const leaderThen = leader.passes[car.passes.length - 1];
      gap = behind > 0 ? { laps: behind } : { ticks: last - (leaderThen ?? last) };
    }
    return {
      carId,
      laps: count,
      lastLap: laps.at(-1) ?? null,
      bestLap: count ? Math.min(...laps) : null,
      gap,
      finished: car.finished,
    };
  });
}
