import type { Powerbase } from "#libs/powerbase";
import { Store } from "#libs/store";
import type { EventLog } from "#modules/common/api/event-log.ts";

/** What the trace reads of the race: its phase. */
export type TraceRace = {
  readonly state: { readonly phase: string };
  subscribe(listener: () => void): () => void;
};

/**
 * `off` until started; `failed` once a part was refused: the page is not served by the debug server, or that server
 * keeps no trace.
 */
export type TraceStatus = "off" | "on" | "failed";

type TraceOptions = {
  /** Sends a part of the trace; the server's answer. */
  send?: (body: string) => Promise<Response>;
  /** The clock, in ms. */
  now?: () => number;
};

const FLUSH_MS = 300;

const hex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(" ");

const postTrace = (body: string) =>
  fetch(`${import.meta.env.BASE_URL}api/debug/trace`, { method: "POST", body, headers: { "content-type": "text/plain" } });

/**
 * Debug mode: the powerbase's raw packets, both ways, what the connection found, the page's log and the race's phases,
 * one line each, sent every 300 ms to the debug server, which appends them to its trace file.
 */
export class TraceRecorder extends Store<{ status: TraceStatus }> {
  readonly #powerbase: Powerbase;
  readonly #log: EventLog;
  readonly #race: TraceRace;
  readonly #send: (body: string) => Promise<Response>;
  readonly #now: () => number;
  #start = 0;
  #lines: string[] = [];
  #stops: (() => void)[] = [];
  /** The part being sent: the next waits for it, so that the parts reach the file in their order. */
  #sending: Promise<void> | null = null;

  constructor(powerbase: Powerbase, log: EventLog, race: TraceRace, { send = postTrace, now }: TraceOptions = {}) {
    super({ status: "off" });
    this.#powerbase = powerbase;
    this.#log = log;
    this.#race = race;
    this.#send = send;
    this.#now = now ?? (() => performance.now());
  }

  start() {
    if (this.state.status !== "off") return;
    this.#start = this.#now();
    this.setState({ status: "on" });
    this.#add("--- trace start ---");

    let lastLog = this.#log.state.at(-1)?.id ?? -1;
    let phase = this.#race.state.phase;
    const timer = setInterval(() => void this.flush(), FLUSH_MS);
    this.#stops = [
      this.#powerbase.on("raw", ({ dir, name, bytes }) => this.#add(`${dir} ${name.padEnd(13)} ${hex(bytes)}`)),
      this.#powerbase.on("gatt", (line) => this.#add(`gatt ${line}`)),
      this.#log.subscribe(() => {
        for (const entry of this.#log.state) {
          if (entry.id <= lastLog) continue;
          lastLog = entry.id;
          this.#add(`log ${entry.level}: ${entry.message}`);
        }
      }),
      this.#race.subscribe(() => {
        if (this.#race.state.phase === phase) return;
        phase = this.#race.state.phase;
        this.#add(`race ${phase}`);
      }),
      () => clearInterval(timer),
    ];
  }

  /** A mark in the trace, at the moment something looks wrong on the track. */
  mark() {
    if (this.state.status !== "on") return;
    this.#add("=============== MARK ===============");
    this.#log.add("Marqueur posé dans la trace", "ok");
  }

  /** Sends the lines gathered since the last time, once the part before is sent. */
  flush(): Promise<void> {
    if (this.#sending) return this.#sending;
    if (this.state.status !== "on" || this.#lines.length === 0) return Promise.resolve();
    const body = `${this.#lines.join("\n")}\n`;
    this.#lines = [];
    this.#sending = this.#send(body)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
      })
      .catch((error: unknown) => this.#fail(error))
      .finally(() => {
        this.#sending = null;
      });
    return this.#sending;
  }

  #fail(error: unknown) {
    if (this.state.status !== "on") return;
    for (const stop of this.#stops) stop();
    this.#stops = [];
    this.setState({ status: "failed" });
    const reason = error instanceof Error ? error.message : String(error);
    this.#log.add(
      `Trace arrêtée (${reason}) : la page est-elle servie par le serveur de debug, lancé avec ARC_TRACE_FILE ?`,
      "error",
    );
  }

  #add(line: string) {
    const seconds = ((this.#now() - this.#start) / 1000).toFixed(3).padStart(9);
    this.#lines.push(`${seconds} ${line}`);
  }
}
