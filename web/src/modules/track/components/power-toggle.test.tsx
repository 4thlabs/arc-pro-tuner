import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Store } from "#libs/store";
import type { ConnectionStatus, TrackController } from "#modules/track/api/track-controller.ts";
import { PowerToggle } from "#modules/track/components/power-toggle.tsx";
import { TrackContext } from "#modules/track/hooks/use-track.ts";

afterEach(cleanup);

type FakeState = { status: ConnectionStatus; powered: boolean; commandFailed: boolean; powerLock: string | null };

/** A track whose power follows what the button asks, and that the test connects and locks. */
class FakeTrack extends Store<FakeState> {
  constructor(state: Partial<FakeState> = {}) {
    super({ status: "connected", powered: false, commandFailed: false, powerLock: null, ...state });
  }

  sent: boolean[] = [];

  async setPower(on: boolean) {
    this.sent.push(on);
    // The lock keeps the power off, as the track controller does.
    this.setState({ ...this.state, powered: on && this.state.powerLock === null });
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

  it("sends the power off again while the power is locked", async () => {
    const track = new FakeTrack({ powerLock: "Drapeau jaune" });
    const button = renderToggle(track) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(button.title).toBe("Drapeau jaune : cliquer pour renvoyer la coupure");

    await act(async () => void fireEvent.click(button));
    expect(track.sent).toEqual([false]);
  });

  it("stops the track on a click when the last Command did not get through", async () => {
    const track = new FakeTrack({ powered: false, commandFailed: true });
    const button = renderToggle(track);
    expect(button.textContent).toBe("⚠ Courant ?");

    await act(async () => void fireEvent.click(button));
    expect(track.sent).toEqual([false]);
  });

  it("does not tell the power while disconnected: the powerbase keeps the last Command", () => {
    const button = renderToggle(new FakeTrack({ status: "disconnected", powered: true })) as HTMLButtonElement;
    expect(button.textContent).toBe("Courant ?");
    expect(button.disabled).toBe(true);
  });
});
