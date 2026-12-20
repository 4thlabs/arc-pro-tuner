import { Store } from "#libs/store";

export type LogLevel = "info" | "ok" | "error";

export type LogEntry = { id: number; time: Date; message: string; level: LogLevel };

/** The most entries kept: the oldest go first. */
const LOG_LIMIT = 200;

/** The journal shown at the bottom of every page: what was sent, received, or failed. Newest first. */
export class EventLog extends Store<readonly LogEntry[]> {
  #nextId = 1;

  constructor() {
    super([]);
  }

  add(message: string, level: LogLevel = "info") {
    if (level === "error") console.error(message);
    const entry = { id: this.#nextId++, time: new Date(), message, level };
    this.setState([entry, ...this.state].slice(0, LOG_LIMIT));
  }
}
