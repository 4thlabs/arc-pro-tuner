import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProviders } from "#app-providers.tsx";
import { Powerbase, type PowerbaseEvents } from "#libs/powerbase";
import { createPage } from "#page.ts";

/** A powerbase that only sends what a test tells it to. */
class FakePowerbase extends Powerbase {
  #listeners: { type: keyof PowerbaseEvents; listener: (detail: never) => void }[] = [];
  #connected = false;

  override get connected() {
    return this.#connected;
  }

  override async connect() {
    this.#connected = true;
    return { name: "Fake", powered: false };
  }

  override sendCommand(getPacket: () => Uint8Array<ArrayBuffer>) {
    getPacket();
    return Promise.resolve();
  }

  override on<K extends keyof PowerbaseEvents>(type: K, listener: (detail: PowerbaseEvents[K]) => void) {
    this.#listeners.push({ type, listener: listener as (detail: never) => void });
    return () => {};
  }

  /** A Throttle notification with the lane change double tap flag of car 1..6. */
  doubleTaps(...taps: boolean[]) {
    const cars = taps.map((laneDoubleTap) => ({
      trigger: 0,
      brake: false,
      lane: false,
      laneDoubleTap,
      controllerVersion: 1,
      present: true,
    }));
    const state = { sequence: 0, timestamp: 100, digital: true, picVersion: 0, baseVersion: 0, cars };
    for (const entry of this.#listeners) {
      if (entry.type === "throttle") (entry.listener as (detail: PowerbaseEvents["throttle"]) => void)(state);
    }
  }
}

beforeEach(() => localStorage.clear());
afterEach(cleanup);

async function renderRace() {
  const { router, ...services } = createPage({ history: createMemoryHistory({ initialEntries: ["/race"] }) });
  render(
    <AppProviders {...services}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  await screen.findByText("Start");
  return services;
}

describe("the race page", () => {
  it("sets the race, and waits for the powerbase to start it", async () => {
    const { race } = await renderRace();

    fireEvent.click(screen.getByText("Time"));
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "8" } });
    fireEvent.click(screen.getByLabelText(/Car 3/));

    expect(race.state.config).toMatchObject({ mode: "time", minutes: 8 });
    expect(race.state.config.cars[2]).toBe(true);
    expect((screen.getByText("Start") as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("a lane change double tap", () => {
  it("raises the yellow flag from the controllers whose settings allow it only", () => {
    const powerbase = new FakePowerbase();
    const { tuning, race } = createPage({ history: createMemoryHistory(), powerbase });
    const yellowFlag = vi.spyOn(race, "yellowFlag");
    tuning.setYellowFlag(2, true);

    powerbase.doubleTaps(false, false);
    powerbase.doubleTaps(true, false);
    powerbase.doubleTaps(false, true);

    expect(yellowFlag.mock.calls).toEqual([["car 2"]]);
  });

  describe("during a race", () => {
    let powerbase: FakePowerbase;
    let page: ReturnType<typeof createPage>;

    /** The double tap flags the powerbase sent last, of cars 1..6. */
    let flags: boolean[];

    /** A double tap on each of these cars' controllers, in one notification: the powerbase flips their flags. */
    const tap = (...carIds: number[]) => {
      flags = flags.map((flag, i) => (carIds.includes(i + 1) ? !flag : flag));
      powerbase.doubleTaps(...flags);
    };

    beforeEach(async () => {
      vi.useFakeTimers();
      powerbase = new FakePowerbase();
      // The race page is shown: a restart from a double tap needs its lights.
      page = createPage({ history: createMemoryHistory({ initialEntries: ["/race"] }), powerbase });
      await page.router.load();
      page.tuning.setYellowFlag(1, true);
      page.race.setConfig({ mode: "laps", laps: 5, cars: [true, true, false, false, false, false] });
      await page.track.connect();
      flags = [false, false, false, false, false, false];
      powerbase.doubleTaps(...flags);
      page.race.start();
      // The 5 lights, the longest hold, then race time: a countdown after it is the restart's.
      vi.advanceTimersByTime(5000 + 2500 + 1000);
      expect(page.race.state.phase).toBe("racing");
      page.race.yellowFlag();
    });

    afterEach(() => vi.useRealTimers());

    /** The restarts logged so far, from any source. */
    const restarts = () => page.log.state.filter((entry) => /^Restart( \(|$)/.test(entry.message)).length;
    /** Back to green after the yellow flag of the setup. */
    const backToGreen = () => {
      page.race.resume();
      vi.advanceTimersByTime(4000);
      expect(page.race.state.phase).toBe("racing");
    };

    it("restarts the race once the yellow flag is 2 s old, after 3 lights", () => {
      vi.advanceTimersByTime(2000);
      tap(1);
      expect(page.race.state).toMatchObject({ phase: "countdown", lights: { total: 3 } });
      expect(page.log.state[0]).toMatchObject({ message: "Restart (car 1)" });

      vi.advanceTimersByTime(4000);
      expect(page.race.state.phase).toBe("racing");
      expect(page.track.state.powered).toBe(true);
    });

    it("brings the yellow flag back during the restart's lights", () => {
      vi.advanceTimersByTime(2000);
      tap(1);
      vi.advanceTimersByTime(2000);
      tap(1);

      expect(page.race.state).toMatchObject({ phase: "yellow", lights: null });
      vi.advanceTimersByTime(10_000);
      expect(page.race.state.phase).toBe("yellow");
    });

    it("does neither from a controller not set for it", () => {
      vi.advanceTimersByTime(2000);
      tap(2);
      expect(page.race.state.phase).toBe("yellow");

      page.race.resume();
      vi.advanceTimersByTime(2000);
      tap(2);
      expect(page.race.state.phase).toBe("countdown");
    });

    it("does not restart while another page is shown, and tells why", async () => {
      vi.advanceTimersByTime(2000);
      await page.router.navigate({ to: "/" });
      tap(1);

      expect(page.race.state).toMatchObject({ phase: "yellow", lights: null });
      expect(page.log.state[0]).toMatchObject({
        message: "Restart refused (car 1): the race page is not shown",
        level: "error",
      });
      vi.advanceTimersByTime(10_000);
      expect(page.race.state.phase).toBe("yellow");
    });

    it("does not restart before the yellow flag is 2 s old, and tells why", () => {
      vi.advanceTimersByTime(1900);
      tap(1);

      expect(page.race.state).toMatchObject({ phase: "yellow", lights: null });
      expect(page.log.state[0]).toMatchObject({
        message: "Restart refused (car 1): the yellow flag is less than 2 s old",
        level: "error",
      });
      expect(restarts()).toBe(0);
    });

    it("raises the yellow flag, and does not restart, when two controllers tap in the same notification", () => {
      page.tuning.setYellowFlag(2, true);
      backToGreen();
      const before = restarts();

      tap(1, 2);
      expect(page.race.state).toMatchObject({ phase: "yellow", lights: null });
      expect(restarts()).toBe(before);
      vi.advanceTimersByTime(10_000);
      expect(page.race.state.phase).toBe("yellow");
    });

    it("raises the yellow flag, and does not restart, on two double taps 300 ms apart", () => {
      backToGreen();
      const before = restarts();

      tap(1);
      vi.advanceTimersByTime(300);
      tap(1);
      expect(page.race.state).toMatchObject({ phase: "yellow", lights: null });
      expect(restarts()).toBe(before);
    });

    it("raises the yellow flag on a flip of the bit to 1, and restarts on its flip back to 0", () => {
      backToGreen();

      tap(1);
      expect(flags[0]).toBe(true);
      expect(page.race.state.phase).toBe("yellow");

      vi.advanceTimersByTime(2000);
      tap(1);
      expect(flags[0]).toBe(false);
      expect(page.race.state).toMatchObject({ phase: "countdown", lights: { total: 3 } });
      expect(page.log.state[0]).toMatchObject({ message: "Restart (car 1)" });
      vi.advanceTimersByTime(4000);
      expect(page.race.state.phase).toBe("racing");
    });

    it("raises the yellow flag while another page is shown", async () => {
      backToGreen();

      await page.router.navigate({ to: "/" });
      tap(1);
      expect(page.race.state.phase).toBe("yellow");
      expect(page.log.state[0]).toMatchObject({ message: "Yellow flag (car 1)" });
    });
  });
});
