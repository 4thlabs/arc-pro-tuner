import {
  CAR_COUNT,
  type CarCommand,
  type CarThrottle,
  CommandState,
  encodeCommand,
  LapTimer,
  Powerbase,
  TICKS_PER_SECOND,
  type ThrottleState,
} from "#libs/powerbase";
import { Store } from "#libs/store";
import type { EventLog } from "#modules/common/api/event-log.ts";
import { formatLap } from "#modules/common/helpers/format-lap.ts";

export type ConnectionStatus = "unsupported" | "disconnected" | "connecting" | "connected";

/** What the settings give the Command for a car. Pace on or off is the controller's: it lives only while connected. */
export type CarDrive = Omit<CarCommand, "pace">;

export type TrackSnapshot = {
  status: ConnectionStatus;
  /** The powerbase's name, once connected. */
  deviceName: string | null;
  /** The track has power. */
  powered: boolean;
  /** The last Command did not reach the powerbase: the track may not be as `powered` says. */
  commandFailed: boolean;
  /** Why the power stays off whoever asks for it, as during a race's lights and yellow flags; null when it may go on. */
  powerLock: string | null;
  /** Car 1..6 runs as a pace car. */
  pace: readonly boolean[];
  /** Controller of car 1..6, from the last Throttle notification; null before the first. */
  live: readonly (CarThrottle | null)[];
  /** Laps of car 1..6, in ticks, oldest first. */
  laps: readonly (readonly number[])[];
};

/** A car crossed the finish line, at `time` on the powerbase clock, in ticks. */
export type TrackPass = { carId: number; time: number };

/** How many times with power the lap timers keep: those of the last seconds are enough. */
const POWERED_KEPT = 16;

const sixOf = <T>(value: T): T[] => Array.from({ length: CAR_COUNT }, () => value);

/**
 * The track as the page sees it: the connection, the power, the pace cars, the controllers and the laps. It sends the
 * Command again each time one of these changes. One instance, created in `createPage`.
 */
export class TrackController extends Store<TrackSnapshot> {
  readonly #powerbase: Powerbase;
  readonly #log: EventLog;
  #cars: CarDrive[] = sixOf({ power: 100, brake: 0, paceSpeed: 30 });
  /** The cars that may run, all when null: the others get no power and no pace car. */
  #enabled: readonly boolean[] | null = null;
  readonly #passListeners = new Set<(pass: TrackPass) => void>();
  readonly #doubleTapListeners = new Set<(carId: number) => void>();
  /** The lane change double tap flag of car 1..6 in the last Throttle notification; null before the first. */
  #doubleTaps: readonly boolean[] | null = null;
  readonly #timers = Array.from({ length: CAR_COUNT }, () => new LapTimer());
  #pendingThrottle: ThrottleState | null = null;
  /** The powerbase clock, in ticks, from the last Throttle notification, and when it came, in ms. */
  #clock: { time: number; at: number } | null = null;
  /**
   * The last times the track had power, on the powerbase clock, `until` null while it has. A lap counts within one only.
   * Several are kept: a pass is told up to 2 s late, after the power may have gone off and on again.
   */
  #powered: { since: number; until: number | null }[] = [];
  /**
   * The power of the last Command written, or read on connecting: what the powerbase runs. A change is placed on the
   * clock when its Command is written, not when it is asked for, as the write may wait behind others.
   */
  #written = false;

  constructor(powerbase: Powerbase, log: EventLog, supported = Powerbase.supported) {
    super({
      status: supported ? "disconnected" : "unsupported",
      deviceName: null,
      powered: false,
      commandFailed: false,
      powerLock: null,
      pace: sixOf(false),
      live: sixOf(null),
      laps: sixOf([]),
    });
    this.#powerbase = powerbase;
    this.#log = log;

    powerbase.on("throttle", (state) => this.#onThrottle(state));
    powerbase.on("slot", ({ carId, finish }) => this.#onPass(carId, finish));
    powerbase.on("warning", (message) => log.add(message, "error"));
    powerbase.on("disconnect", () => this.#onDisconnect());
  }

  get connected(): boolean {
    return this.state.status === "connected";
  }

  async connect() {
    this.#patch({ status: "connecting" });
    try {
      const { name, powered } = await this.#powerbase.connect();
      this.#wrote(powered, this.#clockNow());
      // The powerbase kept the last Command that reached it: one sent while the link was down never did. The page's
      // Command goes now, with the power as it was unless it is locked off.
      const on = powered && this.state.powerLock === null;
      this.#patch({ status: "connected", deviceName: name ?? "powerbase", powered: on });
      this.#log.add(`Connected to ${name ?? "the powerbase"} (power ${on ? "ON" : "OFF"})`, "ok");
      this.#send();
    } catch (error) {
      this.#patch({ status: "disconnected", deviceName: null });
      this.#log.add(`Connection: ${messageOf(error)}`, "error");
    }
  }

  disconnect() {
    this.#powerbase.disconnect();
  }

  /**
   * Turns the track power on or off. The requested state is kept even if the write fails: the next Command carries it
   * again, so an old failure can never bring back an older state.
   */
  async setPower(on: boolean) {
    const lock = this.state.powerLock;
    if (on && lock !== null) {
      this.#log.add(`Power ON refused: ${lock}`, "error");
      return;
    }
    this.#patch({ powered: on });
    try {
      await this.#sendCommand();
      this.#log.add(on ? "Power ON" : "Power OFF", "ok");
    } catch (error) {
      this.#log.add(`Power ${on ? "ON" : "OFF"} not sent: ${messageOf(error)}`, "error");
    }
  }

  /** Cuts the power and keeps it off until called with null, `reason` telling why; null lets it go on again. */
  lockPower(reason: string | null) {
    if (reason === this.state.powerLock) return;
    this.#patch({ powerLock: reason });
    if (reason !== null) void this.setPower(false);
  }

  /** Turns car `carId`'s pace car on or off. */
  setPace(carId: number, on: boolean) {
    if (this.state.pace[carId - 1] === on) return;
    this.#patch({ pace: this.state.pace.map((pace, i) => (i === carId - 1 ? on : pace)) });
    this.#send();
  }

  /** The settings of the 6 cars: the Command goes again when the power, the brake or the pace speed changed. */
  setCars(cars: readonly CarDrive[]) {
    const next = cars.slice(0, CAR_COUNT).map(({ power, brake, paceSpeed }) => ({ power, brake, paceSpeed }));
    if (JSON.stringify(next) === JSON.stringify(this.#cars)) return;
    this.#cars = next;
    this.#send();
  }

  /** Gives power only to the cars of `enabled`, or to all of them with null: the Command goes again. */
  setEnabled(enabled: readonly boolean[] | null) {
    if (JSON.stringify(enabled) === JSON.stringify(this.#enabled)) return;
    this.#enabled = enabled;
    this.#send();
  }

  /** Calls `listener` on each pass on the finish line; returns the function that stops it. */
  onPass(listener: (pass: TrackPass) => void): () => void {
    this.#passListeners.add(listener);
    return () => this.#passListeners.delete(listener);
  }

  /**
   * Calls `listener` with the car's id when a driver double taps the lane change button; returns the function that
   * stops it. The powerbase flips the car's flag at each double tap, and keeps it until the next: each change of the
   * flag is one double tap, either way. The first notification after connecting only gives the flag as it is.
   */
  onLaneDoubleTap(listener: (carId: number) => void): () => void {
    this.#doubleTapListeners.add(listener);
    return () => this.#doubleTapListeners.delete(listener);
  }

  async sendProfile(carId: number, values: readonly number[]) {
    try {
      await this.#powerbase.sendProfile(carId, values);
      this.#log.add(`Profile ${carId} sent`, "ok");
    } catch (error) {
      this.#log.add(`Profile ${carId}: ${messageOf(error)}`, "error");
    }
  }

  clearLaps() {
    for (const timer of this.#timers) timer.clear();
    this.#patch({ laps: this.#timers.map((timer) => timer.laps) });
    this.#log.add("Lap times cleared");
  }

  // The power off stays in the racing state, every car with a power of 0 and no pace car. The no-power state would not
  // stop a car: there, the powerbase no longer sends the cars any order, and a car keeps the speed it last had.
  // Built when the write starts: the latest state goes, the merged calls' included.
  #commandPacket = () =>
    encodeCommand(
      CommandState.RACING,
      this.#cars.map((car, i) =>
        !this.state.powered || (this.#enabled && !this.#enabled[i])
          ? { ...car, power: 0, pace: false }
          : { ...car, pace: this.state.pace[i] ?? false },
      ),
    );

  /** The powerbase runs the track with the power `on` since `at`, on its clock: a Command with it was written. */
  #wrote(on: boolean, at: number | null) {
    if (on === this.#written) return;
    this.#written = on;
    this.#powerChanged(on, at);
  }

  // The power a write carries, and the clock when it starts, count once it succeeded: a failed write changed nothing.
  // Merged calls share the write of the first, whose packet alone is built.
  #sendCommand(): Promise<unknown> {
    if (!this.#powerbase.connected) return Promise.resolve();
    let written: { on: boolean; at: number | null } | null = null;
    const packet = () => {
      written = { on: this.state.powered, at: this.#clockNow() };
      return this.#commandPacket();
    };
    return this.#powerbase.sendCommand(packet).then(
      () => {
        if (written) this.#wrote(written.on, written.at);
        if (this.state.commandFailed) this.#patch({ commandFailed: false });
      },
      (error: unknown) => {
        this.#patch({ commandFailed: true });
        throw error;
      },
    );
  }

  #send() {
    this.#sendCommand().catch((error: unknown) => this.#log.add(`Command: ${messageOf(error)}`, "error"));
  }

  // Throttle notifications arrive many times per second: one state change per frame.
  #onThrottle(state: ThrottleState) {
    // The clock went back: the powerbase restarted it. The times of the power changes were on the old one.
    if (this.#clock && state.timestamp < this.#clock.time) {
      this.#powered = this.state.powered ? [{ since: Number.NEGATIVE_INFINITY, until: null }] : [];
    }
    this.#clock = { time: state.timestamp, at: performance.now() };
    this.#onDoubleTaps(state.cars.map((car) => car.laneDoubleTap));
    if (!this.#pendingThrottle) {
      requestAnimationFrame(() => {
        if (this.#pendingThrottle) this.#patch({ live: this.#pendingThrottle.cars });
        this.#pendingThrottle = null;
      });
    }
    this.#pendingThrottle = state;
  }

  // Told at once, not on the next frame: a yellow flag cannot wait.
  #onDoubleTaps(taps: readonly boolean[]) {
    const before = this.#doubleTaps;
    this.#doubleTaps = taps;
    // The first notification only records the flags: they may be on after earlier double taps.
    if (!before) return;
    // The powerbase flips a car's flag at each double tap: a change, either way, is one.
    taps.forEach((tap, i) => {
      if (tap === before[i]) return;
      for (const listener of this.#doubleTapListeners) listener(i + 1);
    });
  }

  // With the power off, the powerbase clock runs on, as the page stays in the racing state: a car put back on the track
  // by hand over the line makes no lap, and no lap spans a change of the power. The race does not get such a pass
  // either, as during its yellow flags. A pass is told up to 2 s late (each car's Slot comes every 1.8 s): it is placed by
  // its own time on the powerbase clock, not by when it is told.
  #onPass(carId: number, finish: [number, number]) {
    const timer = this.#timers[carId - 1];
    const pass = timer?.pass(finish, (from, to) => this.#poweredAll(from, to));
    if (!timer || !pass) return;
    this.#patch({ laps: this.state.laps.map((laps, i) => (i === carId - 1 ? timer.laps : laps)) });
    if (pass.lap) this.#log.add(`Car ${carId}: ${formatLap(pass.lap)} (lane ${pass.lane})`);
    if (!this.#poweredAll(pass.time, pass.time)) return;
    for (const listener of this.#passListeners) listener({ carId, time: pass.time });
  }

  // The pace cars are turned off on the page's side: a reconnection never starts one by itself.
  #onDisconnect() {
    for (const timer of this.#timers) timer.restart();
    this.#pendingThrottle = null;
    this.#doubleTaps = null;
    this.#patch({ status: "disconnected", deviceName: null, pace: sixOf(false), live: sixOf(null) });
    this.#log.add("Powerbase disconnected", "error");
  }

  #powerChanged(on: boolean, now: number | null) {
    // With no clock to place the change on, the next pass starts a new lap, whenever it was.
    if (now === null) for (const timer of this.#timers) timer.restart();
    if (on) {
      this.#powered = [...this.#powered, { since: now ?? Number.NEGATIVE_INFINITY, until: null }].slice(-POWERED_KEPT);
    } else {
      const last = this.#powered.at(-1);
      if (last?.until === null) last.until = now ?? Number.NEGATIVE_INFINITY;
    }
  }

  /** Whether the track had power from `from` to `to`, on the powerbase clock. */
  #poweredAll(from: number, to: number): boolean {
    return this.#powered.some(({ since, until }) => from >= since && (until === null || to <= until));
  }

  /**
   * The powerbase clock now, in ticks: the last Throttle's, which come every 300 ms, and the time since. Null before the
   * first, or while the clock stands at 0.
   */
  #clockNow(): number | null {
    if (!this.#clock?.time) return null;
    return this.#clock.time + Math.round(((performance.now() - this.#clock.at) * TICKS_PER_SECOND) / 1000);
  }

  #patch(patch: Partial<TrackSnapshot>) {
    this.setState({ ...this.state, ...patch });
  }
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
