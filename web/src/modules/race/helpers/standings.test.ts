import { describe, expect, it } from "vitest";
import { standings } from "#modules/race/helpers/standings.ts";

const car = (passes: number[], finished = false) => ({ passes, finished });

describe("standings", () => {
  it("ranks by laps, then by who did them first, and gives the gaps", () => {
    const cars = [car([100, 700]), car([120, 650, 1200]), car([150, 690]), car([]), car([]), car([])];
    const table = standings(cars, [true, true, true, true, false, false]);

    expect(table.map((s) => s.carId)).toEqual([2, 3, 1, 4]);
    expect(table[0]).toMatchObject({ laps: 2, lastLap: 550, bestLap: 530, gap: null });
    expect(table[1]).toMatchObject({ laps: 1, gap: { laps: 1 } });
    expect(table[3]).toMatchObject({ laps: 0, gap: null });
  });

  it("gives the gap in time on the same lap", () => {
    const table = standings([car([100, 700]), car([120, 650]), car([]), car([]), car([]), car([])], [true, true]);

    expect(table[1]).toMatchObject({ carId: 1, gap: { ticks: 50 } });
  });
});
