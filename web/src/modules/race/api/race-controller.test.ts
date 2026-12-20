import { beforeEach, describe, expect, it } from "vitest";
import { Store } from "#libs/store";
import { EventLog } from "#modules/common/api/event-log.ts";
import {
  RaceController,
  type RaceSettings,
  type RaceTimers,
  type RaceTrack,
} from "#modules/race/api/race-controller.ts";

/** A track that records what the race asks of it. */
class FakeTrack extends Store<{ powered: boolean; powerLock: string | null }> implements RaceTrack {
  connected = true;
  enabled: readonly boolean[] | null = null;
  #passListeners: ((pass: { carId: number; time: number }) => void)[] = [];

  constructor() {
    super({ powered: false, powerLock: null });
  }

  get powerLock() {
    return this.state.powerLock;
  }

  // Each change is published, as the real track does: the race sees every step.
  async setPower(on: boolean) {
    if (on && this.state.powerLock !== null) return;
    this.setState({ ...this.state, powered: on });
  }

  lockPower(reason: string | null) {
    this.setState({ ...this.state, powerLock: reason });
    if (reason !== null) this.setState({ ...this.state, powered: false });
  }

  setEnabled(enabled: readonly boolean[] | null) {
    this.enabled = enabled;
  }

  onPass(listener: (pass: { carId: number; time: number }) => void) {
    this.#passListeners.push(listener);
    return () => {};
  }

  /** The link drops or comes back. */
  setConnected(connected: boolean) {
    this.connected = connected;
    this.setState({ ...this.state });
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
/** The race's settings, as the storage would keep them. */
let kept: KeptSettings;

type KeptSettings = RaceSettings & { config: unknown };

/**
 * Settings kept in memory, as the storage would keep them between visits: a change is shown at once to those who
 * watch, so that the tests stay synchronous.
 */
function keptSettings(): KeptSettings {
  const listeners = new Set<(config: unknown) => void>();
  const settings: KeptSettings = {
    config: undefined,
    watch: (listener) => {
      listeners.add(listener);
      listener(settings.config);
      return () => listeners.delete(listener);
    },
    update: (change) => {
      settings.config = change(settings.config);
      for (const listener of listeners) listener(settings.config);
      return Promise.resolve(settings.config);
    },
  };
  return settings;
}

/** The start: a light each second, the 5th at 5 s, then the shortest hold. */
const toGreen = () => timers.advance(5000 + 500);

beforeEach(async () => {
  track = new FakeTrack();
  timers = new FakeTimers();
  kept = keptSettings();
  race = new RaceController(track, new EventLog(), kept, timers);
  await race.setConfig({ mode: "laps", laps: 2, cars: TWO_CARS });
});

describe("RaceController", () => {
  it("lights the 5 lights without power, then gives power to the racing cars only", () => {
    race.start();
    expect(race.state.phase).toBe("countdown");
    expect(track.enabled).toEqual(TWO_CARS);

    timers.advance(3000);
    expect(race.state.lights).toMatchObject({ lit: 3, total: 5, plan: [1000, 2000, 3000, 4000, 5000, 5500] });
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

  it("keeps the power locked off during the lights and the yellow flags", () => {
    race.start();
    timers.advance(2000);
    expect(track.powerLock).not.toBeNull();
    void track.setPower(true);
    expect(track.state.powered).toBe(false);

    timers.advance(3500);
    expect(track.powerLock).toBeNull();
    race.yellowFlag();
    expect(track.powerLock).not.toBeNull();
    race.resume();
    timers.advance(4000);
    expect(track.powerLock).toBeNull();
    expect(track.state.powered).toBe(true);
  });

  it("counts a green once, and not a cancel", () => {
    race.start();
    toGreen();
    expect(race.state.greens).toBe(1);

    race.yellowFlag();
    race.resume();
    timers.advance(3500);
    race.stop();
    expect(race.state.greens).toBe(1);
  });

  it("goes on counting the laps when the powerbase clock starts again from zero", async () => {
    await race.setConfig({ laps: 5 });
    race.start();
    toGreen();
    track.pass(1, 50_000);
    timers.advance(6000);
    track.pass(1, 50_600);
    // The powerbase is switched off and on: its clock starts again.
    timers.advance(7000);
    track.pass(1, 300);
    timers.advance(6000);
    track.pass(1, 900);

    expect(race.state.cars[0]?.passes).toEqual([50_000, 50_600, 51_300, 51_900]);
  });

  it("does not count the last pass told again after a reconnection", () => {
    race.start();
    toGreen();
    track.pass(1, 1000);
    track.pass(1, 1000);

    expect(race.state.cars[0]?.passes).toEqual([1000]);
  });

  it("stops the lights when the powerbase is gone, and starts them again once it is back", () => {
    race.start();
    timers.advance(2000);
    track.setConnected(false);
    expect(race.state).toMatchObject({ phase: "yellow", lights: null });

    timers.advance(10_000);
    race.resume();
    expect(race.state.phase).toBe("yellow");

    track.setConnected(true);
    race.resume();
    expect(race.state.lights).toMatchObject({ total: 5 });
    toGreen();
    expect(race.state.phase).toBe("racing");
    expect(track.state.powered).toBe(true);
  });

  it("raises the yellow flag when the power is cut from elsewhere", () => {
    race.start();
    toGreen();
    void track.setPower(false);

    expect(race.state.phase).toBe("yellow");
  });

  it("ends a race against the clock on the pass after the time", async () => {
    await race.setConfig({ mode: "time", minutes: 1 });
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

    const again = new RaceController(track, new EventLog(), kept, timers);
    expect(again.state.config).toMatchObject({ mode: "time", minutes: 8, laps: 2, cars: TWO_CARS });
  });

  it("keeps the settings a race started with, whatever the setup becomes, until back to the setup", () => {
    race.start();

    // An import, or another tab.
    void kept.update(() => ({ mode: "time", minutes: 15, cars: [false, false, true, false, false, false] }));

    expect(race.state.setup).toMatchObject({ mode: "time", minutes: 15 });
    expect(race.state.config).toMatchObject({ mode: "laps", cars: TWO_CARS });
    race.stop();
    expect(race.state.config.cars).toEqual(TWO_CARS);
    race.reset();
    expect(race.state.config).toMatchObject({ mode: "time", minutes: 15 });
  });

  it("starts with a change of the setup once it is written, not before", async () => {
    let write = () => {};
    const slow: RaceSettings = {
      watch: (listener) => {
        listener({ mode: "laps", laps: 10, cars: TWO_CARS });
        return () => {};
      },
      // Written when the test says; the watchers are not told yet when it resolves.
      update: (change) =>
        new Promise((resolve) => (write = () => resolve(change({ mode: "laps", laps: 10, cars: TWO_CARS })))),
    };
    const later = new RaceController(track, new EventLog(), slow, timers);

    const changed = later.setConfig({ laps: 2 });
    later.start();
    expect(later.state.phase).toBe("setup");

    write();
    await changed;
    later.start();

    expect(later.state.config.laps).toBe(2);
    expect(later.state.phase).toBe("countdown");
  });

  it("picks the cars that are present only if none is picked", () => {
    const fresh = new RaceController(track, new EventLog(), keptSettings(), timers);
    const present = [false, true, false, true, false, false];

    void fresh.pickPresentCars(present);
    expect(fresh.state.setup.cars).toEqual(present);

    void race.pickPresentCars(present);
    expect(race.state.setup.cars).toEqual(TWO_CARS);
  });

});
