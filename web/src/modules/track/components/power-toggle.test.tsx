import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Store } from "#libs/store";
import type { ConnectionStatus, TrackController } from "#modules/track/api/track-controller.ts";
import { PowerToggle } from "#modules/track/components/power-toggle.tsx";
import { TrackContext } from "#modules/track/hooks/use-track.ts";

afterEach(cleanup);

type FakeState = { status: ConnectionStatus; powered: boolean; powerLock: string | null };

/** A track whose power follows what the button asks, and that the test connects and locks. */
class FakeTrack extends Store<FakeState> {
  constructor(state: Partial<FakeState> = {}) {
    super({ status: "connected", powered: false, powerLock: null, ...state });
  }

  async setPower(on: boolean) {
    this.setState({ ...this.state, powered: on });
  }

  set(patch: Partial<FakeState>) {
    this.setState({ ...this.state, ...patch });
  }
}

function renderToggle(track: FakeTrack) {
  render(
    <TrackContext value={track as unknown as TrackController}>
      <PowerToggle />
    </TrackContext>,
  );
  return screen.getByRole("button");
}

describe("PowerToggle", () => {
  it("shows the power, and turns it the other way", async () => {
    const track = new FakeTrack();
    const button = renderToggle(track);
    expect(button.textContent).toBe("○ Courant OFF");
    expect(button.getAttribute("aria-pressed")).toBe("false");

    await act(async () => void fireEvent.click(button));
    expect(track.state.powered).toBe(true);
    expect(button.textContent).toBe("● Courant ON");
    expect(button.getAttribute("aria-pressed")).toBe("true");

    await act(async () => void fireEvent.click(button));
    expect(track.state.powered).toBe(false);
  });

  it("shows the power the powerbase had on connecting", () => {
    const button = renderToggle(new FakeTrack({ powered: true }));
    expect(button.textContent).toBe("● Courant ON");
  });

  it("cannot be turned on while the power is locked, nor while disconnected", () => {
    const track = new FakeTrack({ powerLock: "Drapeau jaune" });
    const button = renderToggle(track) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.title).toBe("Drapeau jaune");

    act(() => track.set({ powerLock: null, status: "disconnected" }));
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe("○ Courant OFF");
  });
});
