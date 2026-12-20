import { CAR_COUNT, TICKS_PER_SECOND } from "#libs/powerbase";
import { Store } from "#libs/store";
import type { EventLog } from "#modules/common/api/event-log.ts";
import { type LightsPlan, planLights } from "#modules/race/helpers/lights-plan.ts";

export type RaceMode = "laps" | "time";

export type RaceConfig = {
  mode: RaceMode;
  /** The laps of a race in laps. */
  laps: number;
  /** The minutes of a race against the clock. */
  minutes: number;
  /** Car 1..6 takes part. */
  cars: readonly boolean[];
};

/**
 * - `setup`: the race is being set.
 * - `countdown`: the lights come on, the track has no power.
 * - `racing`: green.
 * - `yellow`: yellow flag, no power, the clock stops.
 * - `finishing`: the leader finished, or the time is up: each car finishes on its next pass.
 * - `finished`: every car finished, or the race was stopped.
 */
export type RacePhase = "setup" | "countdown" | "racing" | "yellow" | "finishing" | "finished";

/** A car in the race: its passes on the line, in ticks, the first one the start of its lap 1. */
export type RaceCar = { passes: readonly number[]; finished: boolean };

/** The start lights: `lit` of `total` are on; `plan` says when each comes on, then green. */
export type Lights = { lit: number; total: number; plan: LightsPlan };

export type RaceState = {
  phase: RacePhase;
  config: RaceConfig;
  lights: Lights | null;
  /** How many times the lights went green, the start and each restart: a new value is a green, not a cancel. */
  greens: number;
  cars: readonly RaceCar[];
  /** Car ids, in the order they finished. */
  finishOrder: readonly number[];
};

/** What the race needs of the track. */
export type RaceTrack = {
  readonly connected: boolean;
  readonly state: { readonly powered: boolean };
  subscribe(listener: () => void): () => void;
  setPower(on: boolean): Promise<void>;
  /** Cuts the power and keeps it off, whoever asks, until called with null. */
  lockPower(reason: string | null): void;
  setEnabled(enabled: readonly boolean[] | null): void;
  onPass(listener: (pass: { carId: number; time: number }) => void): () => void;
};

/** The clock and the timers, which tests replace. */
export type RaceTimers = {
  now(): number;
  setTimeout(run: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
  random(): number;
};

const browserTimers: RaceTimers = {
  now: () => performance.now(),
  setTimeout: (run, ms) => setTimeout(run, ms),
  clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
  random: () => Math.random(),
};

/** The key of the race's settings in the storage. */
export const RACE_SETTING = "race";

/** The race's settings as kept: read before the page starts (unchecked), and written on each change. */
export type RaceSettings = { config: unknown; save(config: RaceConfig): void };

const LIGHT_MS = 1000;
/** At the start the lights stay on a random while, so that nobody can guess the green. */
const START_HOLD_MS = { min: 500, max: 2500 };
const START_LIGHTS = 5;
const RESTART_LIGHTS = 3;

export const RACE_LIMITS = { laps: { min: 1, max: 999 }, minutes: { min: 1, max: 120 } } as const;

const sixOf = <T>(value: T): T[] => Array.from({ length: CAR_COUNT }, () => value);

/** 1st, 2nd, 3rd, 4th… */
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
const newCars = (): RaceCar[] => sixOf({ passes: [], finished: false });

/**
 * A race: the lights, the power, the laps of each car and the finish. It drives the track's power, and gives power only
 * to the cars that race and have not finished. One instance, created in `createPage`: a race goes on while another
 * page is open.
 */
export class RaceController extends Store<RaceState> {
  readonly #track: RaceTrack;
  readonly #log: EventLog;
  readonly #save: (config: RaceConfig) => void;
  readonly #timers: RaceTimers;
  #timer: unknown = null;
  /** The phase that green brings back: racing, or finishing after a yellow flag. */
  #resumeTo: "racing" | "finishing" = "racing";
  /** The race went green once: a countdown after that is a restart. */
  #raced = false;
  /** The race clock, in ms, without the yellow flags: what ran before `#since`, and since when it runs. */
  #elapsed = 0;
  #since: number | null = null;
  /**
   * The powerbase clock starts again from 0 when the powerbase does. The passes are kept on one timeline: after a
   * restart, `#offset` puts the new clock's times after the old ones, by the time that went by.
   */
  #epoch = 0;
  #offset = 0;
  /** The last raw time of car 1..6 on the powerbase clock, and the epoch of that clock. */
  #raw: ({ time: number; epoch: number } | null)[] = sixOf(null);
  /** The latest pass on the timeline, in ticks, and when it came, on `timers.now()`. */
  #latest: { time: number; at: number } | null = null;
  /** Settings imported during a race, taken when it ends: until then the race keeps its own. */
  #importedConfig: RaceConfig | null = null;

  constructor(track: RaceTrack, log: EventLog, settings: RaceSettings, timers: RaceTimers = browserTimers) {
    const config = sanitizeConfig(asConfig(settings.config));
    super({ phase: "setup", config, lights: null, greens: 0, cars: newCars(), finishOrder: [] });
    this.#track = track;
    this.#log = log;
    this.#save = (next) => settings.save(next);
    this.#timers = timers;

    track.onPass(({ carId, time }) => this.#onPass(carId, time));
    // Power cut or connection lost during the race: a yellow flag, the clock stops. Lost during the lights: they stop,
    // and wait for the powerbase.
    track.subscribe(() => {
      const { phase } = this.state;
      const running = phase === "racing" || phase === "finishing";
      if (running && (!track.state.powered || !track.connected)) this.yellowFlag();
      else if (phase === "countdown" && !track.connected) this.#holdCountdown();
    });
  }

  /** The race clock, in ms: it does not run during a yellow flag. */
  elapsed(): number {
    return this.#elapsed + (this.#since === null ? 0 : this.#timers.now() - this.#since);
  }

  setConfig(config: Partial<RaceConfig>) {
    if (this.state.phase !== "setup") return;
    const next = sanitizeConfig({ ...this.state.config, ...config });
    this.#patch({ config: next });
    this.#save(next);
  }

  /**
   * Settings an import wrote: taken now in the setup, else when the race is left (back to the setup, or the next
   * start). Until then the race and its results keep their own: the standings show the cars that raced.
   */
  reloadConfig(config: unknown) {
    const imported = sanitizeConfig(asConfig(config));
    if (this.state.phase === "setup") this.#patch({ config: imported });
    else this.#importedConfig = imported;
  }

  /** The lights, then green. The cars that do not race get no power. */
  start() {
    if (this.state.phase !== "setup" && this.state.phase !== "finished") return;
    this.#takeImportedConfig();
    const { config } = this.state;
    if (!config.cars.some(Boolean)) return;
    this.#clearTimer();
    this.#elapsed = 0;
    this.#since = null;
    this.#resumeTo = "racing";
    this.#raced = false;
    this.#epoch = 0;
    this.#offset = 0;
    this.#raw = sixOf(null);
    this.#latest = null;
    this.#patch({ cars: newCars(), finishOrder: [] });
    this.#track.setEnabled(config.cars);
    this.#log.add(config.mode === "laps" ? `${config.laps}-lap race` : `${config.minutes}-minute race`, "ok");
    this.#startLights();
  }

  /** Yellow flag: no power, the clock stops. During the restart's lights, they start again. */
  yellowFlag() {
    const { phase } = this.state;
    if (phase === "countdown" && this.#elapsed > 0) {
      this.#clearTimer();
      this.#track.lockPower("Yellow flag");
      this.#patch({ phase: "yellow", lights: null });
      return;
    }
    if (phase !== "racing" && phase !== "finishing") return;
    this.#clearTimer();
    this.#elapsed = this.elapsed();
    this.#since = null;
    this.#resumeTo = phase;
    this.#patch({ phase: "yellow" });
    this.#track.lockPower("Yellow flag");
    this.#log.add("Yellow flag", "error");
  }

  /** After a yellow flag: 3 lights, then green; the 5 of the start if the race never went green. */
  resume() {
    if (this.state.phase !== "yellow") return;
    if (!this.#track.connected) {
      this.#log.add("Cannot resume: powerbase disconnected", "error");
      return;
    }
    if (this.#raced) this.#countdown(RESTART_LIGHTS, LIGHT_MS);
    else this.#startLights();
  }

  /** Ends the race now: no power, the standings as they are. */
  stop() {
    const { phase } = this.state;
    if (phase === "setup" || phase === "finished") return;
    this.#finish("Race stopped");
  }

  /** Back to the setup. */
  reset() {
    if (this.state.phase !== "finished") this.stop();
    this.#patch({ phase: "setup", lights: null, cars: newCars(), finishOrder: [] });
    this.#elapsed = 0;
    this.#takeImportedConfig();
  }

  #takeImportedConfig() {
    if (!this.#importedConfig) return;
    this.#patch({ config: this.#importedConfig });
    this.#importedConfig = null;
  }

  /** The start's 5 lights, the green a random while after the last: nobody can guess it. */
  #startLights() {
    this.#countdown(START_LIGHTS, START_HOLD_MS.min + this.#timers.random() * (START_HOLD_MS.max - START_HOLD_MS.min));
  }

  /** The powerbase is gone during the lights: they stop, the power stays off, Reprendre starts them again. */
  #holdCountdown() {
    this.#clearTimer();
    // The phase first: the track's change would bring the race back here while it is still counting down.
    this.#patch({ phase: "yellow", lights: null });
    this.#track.lockPower("Powerbase disconnected");
    this.#log.add("Powerbase disconnected: start on hold", "error");
  }

  #countdown(total: number, holdMs: number) {
    this.#clearTimer();
    this.#track.lockPower("Start in progress");
    const plan = planLights(this.#timers.now() + LIGHT_MS, total, LIGHT_MS, holdMs);
    this.#patch({ phase: "countdown", lights: { lit: 0, total, plan } });
    // Each step waits for its time in the plan, not for a delay after the last one: a late timer does not delay the
    // next light.
    const wait = (lit: number) => {
      const at = plan[lit] ?? this.#timers.now();
      this.#timer = this.#timers.setTimeout(() => {
        if (lit === total) return this.#green();
        this.#patch({ lights: { lit: lit + 1, total, plan } });
        wait(lit + 1);
      }, Math.max(0, at - this.#timers.now()));
    };
    wait(0);
  }

  #green() {
    this.#timer = null;
    if (!this.#track.connected) return this.#holdCountdown();
    this.#raced = true;
    const first = this.#elapsed === 0;
    this.#since = this.#timers.now();
    // The track has power before the race says it runs: the race takes a running track without power for a cut, and
    // would raise the yellow flag.
    this.#track.setEnabled(this.#runningCars());
    this.#track.lockPower(null);
    void this.#track.setPower(true);
    this.#patch({ phase: this.#resumeTo, lights: null, greens: this.state.greens + 1 });
    this.#log.add(first ? "Go!" : "Resumed", "ok");
    this.#scheduleTimeUp();
  }

  #scheduleTimeUp() {
    const { config, phase } = this.state;
    if (config.mode !== "time" || phase !== "racing") return;
    const left = config.minutes * 60_000 - this.elapsed();
    this.#timer = this.#timers.setTimeout(() => this.#timeUp(), Math.max(0, left));
  }

  #timeUp() {
    this.#timer = null;
    if (this.state.phase !== "racing") return;
    this.#patch({ phase: "finishing" });
    this.#log.add("Time is up: last lap", "ok");
  }

  #onPass(carId: number, raw: number) {
    const { phase, config, cars } = this.state;
    const yellowFrom = phase === "yellow" ? this.#resumeTo : null;
    const finishing = phase === "finishing" || yellowFrom === "finishing";
    if (phase !== "racing" && !finishing && yellowFrom !== "racing") return;
    const car = cars[carId - 1];
    if (!car || !config.cars[carId - 1] || car.finished) return;
    const time = this.#timeline(carId, raw);
    if (time === null) return;

    const passes = [...car.passes, time];
    const leaderDone = config.mode === "laps" && passes.length - 1 >= config.laps;
    const finished = finishing || leaderDone;
    this.#patch({
      cars: cars.map((c, i) => (i === carId - 1 ? { passes, finished } : c)),
      ...(finished ? { finishOrder: [...this.state.finishOrder, carId] } : {}),
    });
    if (!finished) return;

    this.#log.add(`Car ${carId} finished (${ordinal(this.state.finishOrder.length)})`, "ok");
    if (phase === "racing") {
      this.#clearTimer();
      this.#patch({ phase: "finishing" });
    } else if (phase === "yellow") {
      this.#resumeTo = "finishing";
    }
    if (this.state.cars.every((c, i) => c.finished || !config.cars[i])) {
      this.#finish("Race over");
    } else {
      this.#track.setEnabled(this.#runningCars());
    }
  }

  /** The time of a pass on the race's timeline, or null when it is the car's last pass told again. */
  #timeline(carId: number, raw: number): number | null {
    const seen = this.#raw[carId - 1];
    if (seen?.epoch === this.#epoch) {
      // After a reconnection the powerbase tells the last pass again.
      if (raw === seen.time) return null;
      // Earlier than this car's last pass on the same clock: the powerbase clock started again.
      if (raw < seen.time && this.#latest) {
        this.#epoch += 1;
        const since = Math.round(((this.#timers.now() - this.#latest.at) * TICKS_PER_SECOND) / 1000);
        this.#offset = this.#latest.time + Math.max(1, since) - raw;
        this.#log.add("The powerbase clock restarted from zero: this lap is estimated", "error");
      }
    }
    this.#raw[carId - 1] = { time: raw, epoch: this.#epoch };
    const time = raw + this.#offset;
    if (!this.#latest || time > this.#latest.time) this.#latest = { time, at: this.#timers.now() };
    return time;
  }

  #runningCars = () => this.state.cars.map((car, i) => Boolean(this.state.config.cars[i]) && !car.finished);

  #finish(message: string) {
    this.#clearTimer();
    this.#elapsed = this.elapsed();
    this.#since = null;
    this.#patch({ phase: "finished", lights: null });
    void this.#track.setPower(false);
    this.#track.lockPower(null);
    this.#track.setEnabled(null);
    this.#log.add(message, "ok");
  }

  #clearTimer() {
    if (this.#timer !== null) this.#timers.clearTimeout(this.#timer);
    this.#timer = null;
  }

  #patch(patch: Partial<RaceState>) {
    this.setState({ ...this.state, ...patch });
  }
}


const clampInt = (value: unknown, { min, max }: { min: number; max: number }, fallback: number) =>
  Number.isFinite(Number(value)) ? Math.min(max, Math.max(min, Math.round(Number(value)))) : fallback;

function sanitizeConfig(raw: Partial<Record<keyof RaceConfig, unknown>>): RaceConfig {
  const cars = Array.isArray(raw.cars) ? raw.cars : [];
  return {
    mode: raw.mode === "time" ? "time" : "laps",
    laps: clampInt(raw.laps, RACE_LIMITS.laps, 10),
    minutes: clampInt(raw.minutes, RACE_LIMITS.minutes, 5),
    cars: Array.from({ length: CAR_COUNT }, (_, i) => cars[i] === true),
  };
}

const asConfig = (config: unknown): Partial<Record<keyof RaceConfig, unknown>> =>
  config && typeof config === "object" ? config : {};
