import { describe, expect, it } from "vitest";
import { Store } from "#libs/store";
import { EventLog } from "#modules/common/api/event-log.ts";
import { ScreenWakeLock } from "#modules/screen/api/screen-wake-lock.ts";
import type { ConnectionStatus } from "#modules/track/api/track-controller.ts";

class FakeTrack extends Store<{ status: ConnectionStatus }> {
  constructor() {
    super({ status: "disconnected" });
  }

  set(status: ConnectionStatus) {
    this.setState({ status });
  }

  /** A change of the track that leaves the connection as it is, as a throttle notification. */
  touch() {
    this.setState({ ...this.state });
  }
}

/** A sentinel the test, as the browser, can let go. */
class FakeSentinel extends EventTarget {
  released = false;

  async release() {
    this.released = true;
    this.dispatchEvent(new Event("release"));
  }
}

/** A Screen Wake Lock that grants each request, or refuses it while `refusal` is set. */
class FakeWakeLock {
  sentinels: FakeSentinel[] = [];
  refusal: Error | null = null;

  async request(_type: "screen") {
    if (this.refusal) throw this.refusal;
    const sentinel = new FakeSentinel();
    this.sentinels.push(sentinel);
    return sentinel as unknown as WakeLockSentinel;
  }

  get held(): number {
    return this.sentinels.filter((sentinel) => !sentinel.released).length;
  }
}

class FakeDocument extends EventTarget {
  visibilityState: DocumentVisibilityState = "visible";

  show(visible: boolean) {
    this.visibilityState = visible ? "visible" : "hidden";
    this.dispatchEvent(new Event("visibilitychange"));
  }
}

const settle = () => new Promise((resolve) => setTimeout(resolve));

function setup() {
  const track = new FakeTrack();
  const log = new EventLog();
  const wakeLock = new FakeWakeLock();
  const document = new FakeDocument();
  const screen = new ScreenWakeLock(track, log, { wakeLock, document: document as unknown as Document });
  return { track, log, wakeLock, document, screen };
}

describe("ScreenWakeLock", () => {
  it("keeps the screen on while connected, and lets it go once disconnected", async () => {
    const { track, wakeLock, screen } = setup();
    expect(screen.state.held).toBe(false);

    track.set("connecting");
    await settle();
    expect(wakeLock.held).toBe(0);

    track.set("connected");
    await settle();
    expect(wakeLock.held).toBe(1);
    expect(screen.state.held).toBe(true);

    track.set("disconnected");
    await settle();
    expect(wakeLock.held).toBe(0);
    expect(screen.state.held).toBe(false);
  });

  it("takes the lock again when the page shows after the browser let it go", async () => {
    const { track, wakeLock, document, screen } = setup();
    track.set("connected");
    await settle();

    // The browser lets the lock go when the page is hidden.
    document.show(false);
    await wakeLock.sentinels[0]?.release();
    await settle();
    expect(screen.state.held).toBe(false);
    expect(wakeLock.sentinels).toHaveLength(1);

    document.show(true);
    await settle();
    expect(wakeLock.held).toBe(1);
    expect(wakeLock.sentinels).toHaveLength(2);
    expect(screen.state.held).toBe(true);
  });

  it("does not take the lock while the page is hidden", async () => {
    const { track, wakeLock, document } = setup();
    document.show(false);
    track.set("connected");
    await settle();
    expect(wakeLock.sentinels).toHaveLength(0);

    document.show(true);
    await settle();
    expect(wakeLock.held).toBe(1);
  });

  it("lets go a lock granted after the powerbase was disconnected", async () => {
    const { track, wakeLock, screen } = setup();
    track.set("connected");
    track.set("disconnected");
    await settle();
    expect(wakeLock.sentinels).toHaveLength(1);
    expect(wakeLock.held).toBe(0);
    expect(screen.state.held).toBe(false);
  });

  it("logs a refusal once, and asks again when the page shows again", async () => {
    const { track, log, wakeLock, document, screen } = setup();
    wakeLock.refusal = new Error("battery saver");
    track.set("connected");
    await settle();
    expect(screen.state.held).toBe(false);
    expect(log.state[0]?.message).toBe("Screen wake lock refused: battery saver");

    // The track changes at each throttle notification: the refusal is not asked again.
    for (let i = 0; i < 5; i++) track.touch();
    await settle();
    expect(log.state).toHaveLength(1);

    wakeLock.refusal = null;
    document.show(false);
    document.show(true);
    await settle();
    expect(screen.state.held).toBe(true);
  });

  it("does not keep a refusal answered after the page was hidden meanwhile", async () => {
    const { track, wakeLock, document, screen } = setup();
    let refuse: (error: Error) => void = () => {};
    wakeLock.request = (_type: "screen") =>
      new Promise<WakeLockSentinel>((_, reject) => {
        refuse = reject;
      });
    track.set("connected");
    document.show(false);
    document.show(true);
    // The browser refuses the request of before the page was hidden, once the page shows again.
    const granting = new FakeWakeLock();
    wakeLock.request = (type) => granting.request(type);
    refuse(new Error("page hidden"));
    await settle();

    expect(granting.held).toBe(1);
    expect(screen.state.held).toBe(true);
  });

  it("does nothing where the browser has no Screen Wake Lock", async () => {
    const track = new FakeTrack();
    const screen = new ScreenWakeLock(track, new EventLog(), {
      wakeLock: null,
      document: new FakeDocument() as unknown as Document,
    });
    track.set("connected");
    await settle();
    expect(screen.supported).toBe(false);
    expect(screen.state.held).toBe(false);
  });
});
