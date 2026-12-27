import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Store } from "#libs/store";
import type { RaceController, RacePhase } from "#modules/race/api/race-controller.ts";
import { RaceControls } from "#modules/race/components/race-controls.tsx";
import { RaceContext } from "#modules/race/hooks/use-race.ts";

afterEach(cleanup);

/** A race that only flips between racing and yellow, and counts the flips. */
class FlagRace extends Store<{ phase: RacePhase }> {
  flips = 0;

  constructor() {
    super({ phase: "racing" });
  }

  yellowFlag() {
    this.flips += 1;
    this.setState({ phase: "yellow" });
  }

  resume() {
    this.flips += 1;
    this.setState({ phase: "racing" });
  }

  flagOrRestart() {
    if (this.state.phase === "yellow") this.resume();
    else this.yellowFlag();
  }
}

const space = (repeat: boolean) =>
  act(() => void document.body.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", repeat, bubbles: true })));

describe("RaceControls", () => {
  it("raises the yellow flag once for a held space bar", () => {
    const race = new FlagRace();
    render(
      <RaceContext value={race as unknown as RaceController}>
        <RaceControls />
      </RaceContext>,
    );

    space(false);
    for (let i = 0; i < 10; i++) space(true);

    expect(race.flips).toBe(1);
    expect(race.state.phase).toBe("yellow");
  });
});
