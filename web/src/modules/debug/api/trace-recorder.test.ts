import { describe, expect, it } from "vitest";
import { Powerbase, type PowerbaseEvents } from "#libs/powerbase";
import { Store } from "#libs/store";
import { EventLog } from "#modules/common/api/event-log.ts";
import { TraceRecorder } from "#modules/debug/api/trace-recorder.ts";

/** A powerbase that emits what a test tells it to. */
class FakePowerbase extends Powerbase {
  #listeners: { type: keyof PowerbaseEvents; listener: (detail: never) => void }[] = [];

  override on<K extends keyof PowerbaseEvents>(type: K, listener: (detail: PowerbaseEvents[K]) => void) {
    const entry = { type, listener: listener as (detail: never) => void };
    this.#listeners.push(entry);
    return () => {
      this.#listeners = this.#listeners.filter((other) => other !== entry);
    };
  }

  emit<K extends keyof PowerbaseEvents>(type: K, detail: PowerbaseEvents[K]) {
    for (const entry of this.#listeners) {
      if (entry.type === type) (entry.listener as (detail: PowerbaseEvents[K]) => void)(detail);
    }
  }
}

class FakeRace extends Store<{ phase: string }> {
  constructor() {
    super({ phase: "setup" });
  }

  go(phase: string) {
    this.setState({ phase });
  }
}

function setup(answer = 204) {
  const powerbase = new FakePowerbase();
  const log = new EventLog();
  const race = new FakeRace();
  const sent: string[] = [];
  let time = 0;
  const trace = new TraceRecorder(powerbase, log, race, {
    send: async (body) => {
      sent.push(body);
      return new Response(null, { status: answer });
    },
    now: () => time,
  });
  return { powerbase, log, race, sent, trace, tick: (ms: number) => void (time += ms) };
}

describe("TraceRecorder", () => {
  it("sends nothing until started", async () => {
    const { powerbase, sent, trace } = setup();
    powerbase.emit("raw", { dir: "tx", name: "Command", bytes: new Uint8Array([3, 63]) });
    await trace.flush();

    expect(sent).toEqual([]);
  });

  it("sends the packets, the log, the race's phases and the marks, one line each", async () => {
    const { powerbase, log, race, sent, trace, tick } = setup();
    trace.start();
    tick(1500);
    powerbase.emit("raw", { dir: "tx", name: "Command", bytes: new Uint8Array([3, 0x3f, 0]) });
    race.go("countdown");
    log.add("Départ !", "ok");
    trace.mark();
    await trace.flush();

    expect(sent[0]?.split("\n")).toEqual([
      "    0.000 --- trace start ---",
      "    1.500 tx Command       03 3f 00",
      "    1.500 race countdown",
      "    1.500 log ok: Départ !",
      "    1.500 =============== MARK ===============",
      "    1.500 log ok: Marqueur posé dans la trace",
      "",
    ]);
  });

  it("stops, and says so, when the server keeps no trace", async () => {
    const { powerbase, log, sent, trace } = setup(404);
    trace.start();
    await trace.flush();
    powerbase.emit("raw", { dir: "rx", name: "Slot", bytes: new Uint8Array([1]) });
    await trace.flush();

    expect(trace.state.status).toBe("failed");
    expect(sent).toHaveLength(1);
    expect(log.state.at(-1)?.message).toMatch(/^Trace arrêtée \(HTTP 404\)/);
  });
});
