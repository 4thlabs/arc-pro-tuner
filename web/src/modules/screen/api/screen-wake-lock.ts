import { Store } from "#libs/store";
import type { EventLog } from "#modules/common/api/event-log.ts";
import type { ConnectionStatus } from "#modules/track/api/track-controller.ts";

export type ScreenWakeLockSnapshot = {
  /** The screen is kept on: the browser holds the lock. */
  held: boolean;
};

/** What the lock follows: the track's connection, which `TrackController` gives. */
type Connection = {
  readonly state: { readonly status: ConnectionStatus };
  subscribe(listener: () => void): () => void;
};

/** The page's visibility, which the browser's lock follows. */
type Visibility = Pick<Document, "visibilityState" | "addEventListener">;

type ScreenWakeLockOptions = {
  /** The Screen Wake Lock API, the browser's unless given; null where there is none. */
  wakeLock?: Pick<WakeLock, "request"> | null;
  document?: Visibility;
};

/**
 * Keeps the screen on while the powerbase is connected, in a race or not, and lets it go off once disconnected. The
 * browser lets the lock go when the page is hidden: it is taken again when the page shows. Where the browser has no
 * Screen Wake Lock, nothing changes.
 */
export class ScreenWakeLock extends Store<ScreenWakeLockSnapshot> {
  readonly #connection: Connection;
  readonly #log: EventLog;
  readonly #wakeLock: Pick<WakeLock, "request"> | null;
  readonly #document: Visibility;
  #sentinel: WakeLockSentinel | null = null;
  #requesting = false;
  /** The lock was refused while it was wanted: asked again only once it is no longer wanted, then wanted again. */
  #refused = false;
  /** Counts the times the lock stopped being wanted: a refusal from before such a time is not kept. */
  #unwanted = 0;

  constructor(
    connection: Connection,
    log: EventLog,
    { wakeLock = globalThis.navigator?.wakeLock ?? null, document = globalThis.document }: ScreenWakeLockOptions = {},
  ) {
    super({ held: false });
    this.#connection = connection;
    this.#log = log;
    this.#wakeLock = wakeLock;
    this.#document = document;
    if (!wakeLock) return;
    connection.subscribe(() => this.#sync());
    document.addEventListener("visibilitychange", () => this.#sync());
  }

  /** Whether the browser can keep the screen on. */
  get supported(): boolean {
    return this.#wakeLock !== null;
  }

  get #wanted(): boolean {
    return this.#connection.state.status === "connected" && this.#document.visibilityState === "visible";
  }

  /**
   * Takes the lock, or lets it go, as the connection and the page's visibility now want. Called at each change of the
   * track, many times a second while the controllers send their throttle: a refusal is not asked again each time.
   */
  #sync() {
    const wanted = this.#wanted;
    if (!wanted) {
      this.#refused = false;
      this.#unwanted++;
    }
    if (wanted && !this.#sentinel && !this.#refused) void this.#request();
    if (!wanted && this.#sentinel) this.#release();
  }

  async #request() {
    if (this.#requesting || !this.#wakeLock) return;
    this.#requesting = true;
    const unwanted = this.#unwanted;
    try {
      const sentinel = await this.#wakeLock.request("screen");
      // Let go by the browser, when the page is hidden: taken again when it shows.
      sentinel.addEventListener("release", () => {
        if (sentinel !== this.#sentinel) return;
        this.#sentinel = null;
        this.setState({ held: false });
        this.#sync();
      });
      this.#sentinel = sentinel;
      this.setState({ held: true });
    } catch (error) {
      // Refused, as when the battery saver is on: asked again once the page shows again, or at the next connection. A
      // refusal of a request the page was hidden or disconnected during is not kept: the next sync asks again.
      if (unwanted === this.#unwanted) this.#refused = true;
      this.#log.add(`Screen wake lock refused: ${error instanceof Error ? error.message : String(error)}`, "error");
    } finally {
      this.#requesting = false;
    }
    // The connection or the page changed while the browser answered.
    this.#sync();
  }

  #release() {
    const sentinel = this.#sentinel;
    this.#sentinel = null;
    this.setState({ held: false });
    sentinel?.release().catch(() => {});
  }
}
