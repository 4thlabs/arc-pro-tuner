import { describe, expect, it } from "vitest";
import { LapTimer } from "./lap-timer.ts";

describe("LapTimer", () => {
  it("measures laps between passes, whatever the lane", () => {
    const timer = new LapTimer();

    expect(timer.pass([0, 0])).toBeNull();
    expect(timer.pass([500, 0])).toEqual({ time: 500, lane: 1, lap: null });
    expect(timer.pass([500, 0])).toBeNull();
    expect(timer.pass([500, 1150])).toEqual({ time: 1150, lane: 2, lap: 650 });
    expect(timer.pass([1800, 1150])).toEqual({ time: 1800, lane: 1, lap: 650 });
    expect(timer.laps).toEqual([650, 650]);
  });

  it("starts again when the powerbase clock restarts", () => {
    const timer = new LapTimer();
    timer.pass([1800, 0]);

    expect(timer.pass([40, 0])).toEqual({ time: 40, lane: 1, lap: null });
    expect(timer.pass([700, 0])).toEqual({ time: 700, lane: 1, lap: 660 });
  });

  it("does not count the first pass after a restart", () => {
    const timer = new LapTimer();
    timer.pass([100, 0]);
    timer.restart();

    expect(timer.pass([800, 0])).toEqual({ time: 800, lane: 1, lap: null });
    expect(timer.laps).toEqual([]);
  });

  it("still knows the last pass after a restart, which Slot tells again", () => {
    const timer = new LapTimer();
    timer.pass([100, 0]);
    timer.restart();

    expect(timer.pass([100, 0])).toBeNull();
    expect(timer.pass([800, 0])).toEqual({ time: 800, lane: 1, lap: null });
    expect(timer.pass([1450, 0])).toEqual({ time: 1450, lane: 1, lap: 650 });
  });
});
