import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Store } from "#libs/store";
import type { RaceController, RacePhase } from "#modules/race/api/race-controller.ts";
import { RaceControls } from "#modules/race/components/race-controls.tsx";
import { RaceContext } from "#modules/race/hooks/use-race.ts";

afterEach(cleanup);

/** A race that only counts what the space bar asks of it: the choice between flag and restart is the controller's. */
class FlagRace extends Store<{ phase: RacePhase }> {
  calls = 0;

  constructor() {
    super({ phase: "racing" });
  }

  flagOrRestart() {
    this.calls += 1;
  }
}

const space = (repeat: boolean) =>
  act(() => void document.body.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", repeat, bubbles: true })));

describe("RaceControls", () => {
  it("acts once for a held space bar", () => {
    const race = new FlagRace();
    render(
      <RaceContext value={race as unknown as RaceController}>
        <RaceControls />
      </RaceContext>,
    );

    space(false);
    for (let i = 0; i < 10; i++) space(true);

    expect(race.calls).toBe(1);
  });
});
