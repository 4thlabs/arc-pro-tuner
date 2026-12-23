import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProviders } from "#app-providers.tsx";
import { Powerbase, type PowerbaseEvents } from "#libs/powerbase";
import { createPage } from "#page.ts";

/** A powerbase that only sends what a test tells it to. */
class FakePowerbase extends Powerbase {
  #listeners: { type: keyof PowerbaseEvents; listener: (detail: never) => void }[] = [];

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
});
