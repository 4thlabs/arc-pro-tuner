import { beforeEach, describe, expect, it } from "vitest";
import { Store } from "#libs/store";
import { EventLog } from "#modules/common/api/event-log.ts";
import { RaceController, type RaceTimers, type RaceTrack } from "#modules/race/api/race-controller.ts";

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

  it("goes on counting the laps when the powerbase clock starts again from zero", () => {
    race.setConfig({ laps: 5 });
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

  it("logs who raised the yellow flag", () => {
    const log = new EventLog();
    race = new RaceController(track, log, localStorage, timers);
    race.setConfig({ mode: "laps", laps: 2, cars: TWO_CARS });
    race.start();
    toGreen();
    race.yellowFlag("car 5");

    expect(race.state.phase).toBe("yellow");
    expect(log.state[0]).toMatchObject({ message: "Yellow flag (car 5)", level: "error" });
  });

  it("logs who restarted the race", () => {
    const log = new EventLog();
    race = new RaceController(track, log, localStorage, timers);
    race.setConfig({ mode: "laps", laps: 2, cars: TWO_CARS });
    race.start();
    toGreen();
    race.flagOrRestart("car 5");
    race.flagOrRestart("car 5");

    expect(log.state.slice(0, 2)).toMatchObject([
      { message: "Restart (car 5)", level: "ok" },
      { message: "Yellow flag (car 5)", level: "error" },
    ]);

    timers.advance(4000);
    race.yellowFlag();
    race.resume();
    expect(log.state[0]).toMatchObject({ message: "Restart", level: "ok" });
  });

  describe("flagOrRestart", () => {
    it("raises the yellow flag during the race", () => {
      race.start();
      toGreen();
      race.flagOrRestart();

      expect(race.state.phase).toBe("yellow");
      expect(track.state.powered).toBe(false);
    });

    it("restarts after a yellow flag: 3 lights, then green", () => {
      race.start();
      toGreen();
      race.flagOrRestart();
      race.flagOrRestart();

      expect(race.state).toMatchObject({ phase: "countdown", lights: { total: 3 } });
      timers.advance(4000);
      expect(race.state.phase).toBe("racing");
      expect(track.state.powered).toBe(true);
    });

    it("brings back the yellow flag during the restart's lights, and logs who did", () => {
      const log = new EventLog();
      race = new RaceController(track, log, localStorage, timers);
      race.setConfig({ mode: "laps", laps: 2, cars: TWO_CARS });
      race.start();
      toGreen();
      timers.advance(1000);
      race.flagOrRestart();
      race.flagOrRestart();
      timers.advance(2000);
      race.flagOrRestart("car 5");

      expect(race.state).toMatchObject({ phase: "yellow", lights: null });
      expect(log.state[0]).toMatchObject({ message: "Yellow flag (car 5)", level: "error" });
      timers.advance(10_000);
      expect(race.state.phase).toBe("yellow");
    });

    it("raises the yellow flag once the leader finished, and the restart goes back to the finish", () => {
      race.start();
      toGreen();
      for (const [carId, time] of [[1, 100], [2, 150], [1, 700], [1, 1300]] as const) track.pass(carId, time);
      expect(race.state.phase).toBe("finishing");

      race.flagOrRestart();
      expect(race.state.phase).toBe("yellow");
      expect(track.state.powered).toBe(false);

      race.flagOrRestart();
      expect(race.state).toMatchObject({ phase: "countdown", lights: { total: 3 } });
      timers.advance(4000);
      expect(race.state.phase).toBe("finishing");
      expect(track.state.powered).toBe(true);
    });

    it("does nothing in the setup, during the start's lights, nor once finished", () => {
      race.flagOrRestart();
      expect(race.state.phase).toBe("setup");

      race.start();
      timers.advance(2000);
      race.flagOrRestart();
      expect(race.state).toMatchObject({ phase: "countdown", lights: { lit: 2, total: 5 } });

      race.stop();
      race.flagOrRestart();
      expect(race.state.phase).toBe("finished");
    });

    it("does not restart while the powerbase is disconnected", () => {
      const log = new EventLog();
      race = new RaceController(track, log, localStorage, timers);
      race.setConfig({ mode: "laps", laps: 2, cars: TWO_CARS });
      race.start();
      toGreen();
      race.flagOrRestart();
      track.setConnected(false);
      race.flagOrRestart();

      expect(race.state.phase).toBe("yellow");
      expect(log.state[0]).toMatchObject({ message: "Cannot resume: powerbase disconnected", level: "error" });
    });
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
