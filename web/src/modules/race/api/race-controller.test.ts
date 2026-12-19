import { beforeEach, describe, expect, it } from "vitest";
import { Store } from "#libs/store";
import { EventLog } from "#modules/common/api/event-log.ts";
import { RaceController, type RaceTimers, type RaceTrack } from "#modules/race/api/race-controller.ts";

/** A track that records what the race asks of it. */
class FakeTrack extends Store<{ powered: boolean }> implements RaceTrack {
  connected = true;
  enabled: readonly boolean[] | null = null;
  #passListeners: ((pass: { carId: number; time: number }) => void)[] = [];

  constructor() {
    super({ powered: false });
  }

  async setPower(on: boolean) {
    this.setState({ powered: on });
  }

  setEnabled(enabled: readonly boolean[] | null) {
    this.enabled = enabled;
  }

  onPass(listener: (pass: { carId: number; time: number }) => void) {
    this.#passListeners.push(listener);
    return () => {};
  }

  pass(carId: number, time: number) {
    for (const listener of this.#passListeners) listener({ carId, time });
  }
}

/** A clock that only moves when the test says so. */
class FakeTimers implements RaceTimers {
  time = 0;
  #queue: { at: number; run: () => void; id: number }[] = [];
  #next = 0;

  now = () => this.time;
  random = () => 0;

  setTimeout = (run: () => void, ms: number) => {
    const id = this.#next++;
    this.#queue.push({ at: this.time + ms, run, id });
    return id;
  };

  clearTimeout = (id: unknown) => {
    this.#queue = this.#queue.filter((timer) => timer.id !== id);
  };

  advance(ms: number) {
    const end = this.time + ms;
    for (;;) {
      const due = this.#queue.filter((timer) => timer.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      this.#queue = this.#queue.filter((timer) => timer !== due);
      this.time = due.at;
      due.run();
    }
    this.time = end;
  }
}

const TWO_CARS = [true, true, false, false, false, false];
let track: FakeTrack;
let timers: FakeTimers;
let race: RaceController;

/** The start: a light each second, the 5th at 5 s, then the shortest hold. */
const toGreen = () => timers.advance(5000 + 500);

beforeEach(() => {
  localStorage.clear();
  track = new FakeTrack();
  timers = new FakeTimers();
  race = new RaceController(track, new EventLog(), localStorage, timers);
  race.setConfig({ mode: "laps", laps: 2, cars: TWO_CARS });
});

describe("RaceController", () => {
  it("lights the 5 lights without power, then gives power to the racing cars only", () => {
    race.start();
    expect(race.state.phase).toBe("countdown");
    expect(track.enabled).toEqual(TWO_CARS);

    timers.advance(3000);
    expect(race.state.lights).toEqual({ lit: 3, total: 5 });
    expect(track.state.powered).toBe(false);

    timers.advance(2500);
    expect(race.state.phase).toBe("racing");
    expect(track.state.powered).toBe(true);
  });

  it("does not count a pass before green, nor the first one after it", () => {
    race.start();
    track.pass(1, 100);
    toGreen();
    track.pass(1, 200);

    expect(race.state.cars[0]?.passes).toEqual([200]);
  });

  it("lets the others finish their lap once the leader is done, cutting each car as it finishes", () => {
    race.start();
    toGreen();
    for (const [carId, time] of [[1, 100], [2, 150], [1, 700], [2, 800], [1, 1300]] as const) track.pass(carId, time);

    expect(race.state.phase).toBe("finishing");
    expect(track.enabled).toEqual([false, true, false, false, false, false]);

    track.pass(2, 1450);
    expect(race.state.phase).toBe("finished");
    expect(race.state.finishOrder).toEqual([1, 2]);
    expect(race.state.cars[1]?.passes).toHaveLength(3);
    expect(track.state.powered).toBe(false);
    expect(track.enabled).toBeNull();
  });

  it("stops the clock on a yellow flag, and gives power back after 3 lights", () => {
    race.start();
    toGreen();
    timers.advance(10_000);
    race.yellowFlag();
    expect(track.state.powered).toBe(false);

    timers.advance(30_000);
    expect(race.elapsed()).toBe(10_000);

    race.resume();
    timers.advance(3000);
    expect(race.state.phase).toBe("countdown");
    timers.advance(1000);
    expect(race.state.phase).toBe("racing");
    expect(track.state.powered).toBe(true);
    timers.advance(2000);
    expect(race.elapsed()).toBe(12_000);
  });

  it("raises the yellow flag when the power is cut from elsewhere", () => {
    race.start();
    toGreen();
    void track.setPower(false);

    expect(race.state.phase).toBe("yellow");
  });

  it("ends a race against the clock on the pass after the time", () => {
    race.setConfig({ mode: "time", minutes: 1 });
    race.start();
    toGreen();
    track.pass(1, 100);
    track.pass(2, 150);
    timers.advance(60_000);
    expect(race.state.phase).toBe("finishing");

    track.pass(2, 6100);
    track.pass(1, 6200);
    expect(race.state.phase).toBe("finished");
    expect(race.state.finishOrder).toEqual([2, 1]);
  });

  it("keeps its setup between visits", () => {
    race.setConfig({ mode: "time", minutes: 8 });

    const again = new RaceController(track, new EventLog(), localStorage, timers);
    expect(again.state.config).toMatchObject({ mode: "time", minutes: 8, laps: 2, cars: TWO_CARS });
  });
});
