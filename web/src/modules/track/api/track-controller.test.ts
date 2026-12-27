import { beforeEach, describe, expect, it } from "vitest";
import { Powerbase, type PowerbaseEvents } from "#libs/powerbase";
import { EventLog } from "#modules/common/api/event-log.ts";
import { TrackController } from "#modules/track/api/track-controller.ts";

/** A powerbase that records the Commands instead of writing them, and emits what a test tells it to. */
class FakePowerbase extends Powerbase {
  link = false;
  commands: number[][] = [];
  #listeners: { type: keyof PowerbaseEvents; listener: (detail: never) => void }[] = [];

  override get connected() {
    return this.link;
  }

  override async connect() {
    this.link = true;
    return { name: "Scalextric ARC", powered: false };
  }

  override sendCommand(getPacket: () => Uint8Array<ArrayBuffer>) {
    this.commands.push([...getPacket()]);
    return Promise.resolve();
  }

  override on<K extends keyof PowerbaseEvents>(type: K, listener: (detail: PowerbaseEvents[K]) => void) {
    this.#listeners.push({ type, listener: listener as (detail: never) => void });
    return () => {};
  }

  emit<K extends keyof PowerbaseEvents>(type: K, detail: PowerbaseEvents[K]) {
    for (const entry of this.#listeners) {
      if (entry.type === type) (entry.listener as (detail: PowerbaseEvents[K]) => void)(detail);
    }
  }

  pass(carId: number, time: number) {
    this.emit("slot", { sequence: 0, carId, finish: [time, 0], pit: [0, 0] });
  }

  /** A Throttle notification: the powerbase clock is at `timestamp`. */
  clock(timestamp: number) {
    this.emit("throttle", { sequence: 0, timestamp, digital: true, picVersion: 0, baseVersion: 0, cars: [] });
  }

  /** A Throttle notification with the lane change double tap flag of car 1..6. */
  doubleTaps(...taps: boolean[]) {
    const cars = taps.map((laneDoubleTap) => ({
      trigger: 0,
      brake: false,
      lane: false,
      laneDoubleTap,
      controllerVersion: 1,
      present: true,
    }));
    this.emit("throttle", { sequence: 0, timestamp: 100, digital: true, picVersion: 0, baseVersion: 0, cars });
  }
}

let powerbase: FakePowerbase;
let track: TrackController;

beforeEach(async () => {
  powerbase = new FakePowerbase();
  track = new TrackController(powerbase, new EventLog(), true);
  await track.connect();
});

describe("TrackController", () => {
  it("sends the ghost bit and the pace speed for a pace car", async () => {
    track.setCars(Array.from({ length: 6 }, () => ({ power: 100, brake: 0, paceSpeed: 30 })));
    await track.setPower(true);
    track.setPace(2, true);

    expect(powerbase.commands.at(-1)?.slice(0, 3)).toEqual([3, 63, 0x80 | 19]);
  });

  // In the no-power state, the powerbase no longer sends the cars any order, and a running car keeps its speed: the power
  // off stays in the racing state, where a power of 0 stops the cars.
  it("stops every car when the power is off: the racing state, a power of 0 and no pace car", async () => {
    track.setCars(Array.from({ length: 6 }, () => ({ power: 100, brake: 0, paceSpeed: 30 })));
    await track.setPower(true);
    track.setPace(2, true);
    await track.setPower(false);

    expect(powerbase.commands.at(-1)?.slice(0, 7)).toEqual([3, 0, 0, 0, 0, 0, 0]);
  });

  it("sends the Command only when the power, the brake or the pace speed changed", () => {
    const cars = Array.from({ length: 6 }, () => ({ power: 80, brake: 0, paceSpeed: 30 }));
    track.setCars(cars);
    const sent = powerbase.commands.length;
    track.setCars(cars.map((car) => ({ ...car })));

    expect(powerbase.commands).toHaveLength(sent);
  });

  it("keeps the requested power in the Commands that follow", async () => {
    await track.setPower(true);
    track.setPace(1, true);

    expect(powerbase.commands.at(-1)?.[0]).toBe(3);
  });

  it("turns the pace cars off when the link drops", () => {
    track.setPace(1, true);
    powerbase.link = false;
    powerbase.emit("disconnect", undefined);

    expect(track.state.status).toBe("disconnected");
    expect(track.state.pace).toEqual([false, false, false, false, false, false]);
  });

  it("counts laps from the passes", async () => {
    await track.setPower(true);
    powerbase.pass(3, 1000);
    powerbase.pass(3, 1650);
    powerbase.pass(3, 2290);

    expect(track.state.laps[2]).toEqual([650, 640]);
    track.clearLaps();
    expect(track.state.laps[2]).toEqual([]);
  });

  it("gives no power and no pace car to the cars left out", async () => {
    track.setCars(Array.from({ length: 6 }, () => ({ power: 100, brake: 0, paceSpeed: 30 })));
    await track.setPower(true);
    track.setPace(2, true);
    track.setEnabled([true, false, true, true, true, true]);

    expect(powerbase.commands.at(-1)?.slice(1, 4)).toEqual([63, 0, 63]);
    track.setEnabled(null);
    expect(powerbase.commands.at(-1)?.slice(1, 4)).toEqual([63, 0x80 | 19, 63]);
  });

  it("keeps the power off while it is locked", async () => {
    track.lockPower("Yellow flag");
    await track.setPower(true);
    expect(track.state.powered).toBe(false);
    expect(powerbase.commands.at(-1)?.slice(0, 2)).toEqual([3, 0]);

    track.lockPower(null);
    await track.setPower(true);
    expect(powerbase.commands.at(-1)?.slice(0, 2)).toEqual([3, 63]);
  });

  it("sends its Command on a reconnection, the power off if it is locked", async () => {
    track.setEnabled([true, false, true, true, true, true]);
    powerbase.link = false;
    powerbase.emit("disconnect", undefined);
    track.lockPower("Yellow flag");
    powerbase.commands = [];
    powerbase.connect = async () => {
      powerbase.link = true;
      return { name: "Scalextric ARC", powered: true };
    };

    await track.connect();

    expect(track.state.powered).toBe(false);
    expect(powerbase.commands.at(-1)?.slice(0, 3)).toEqual([3, 0, 0]);
  });

  it("counts no lap with the power off, nor across a change of the power", async () => {
    await track.setPower(true);
    powerbase.pass(3, 1000);
    powerbase.pass(3, 1650);
    await track.setPower(false);
    // Pushed over the line by hand, the powerbase clock running on.
    powerbase.pass(3, 9000);
    powerbase.pass(3, 9700);
    await track.setPower(true);
    powerbase.pass(3, 20000);
    powerbase.pass(3, 20640);

    expect(track.state.laps[2]).toEqual([650, 640]);
  });

  it("places a pass told late by its time on the powerbase clock, not by when it is told", async () => {
    powerbase.clock(900);
    await track.setPower(true);
    powerbase.pass(3, 1000);
    powerbase.pass(3, 1650);
    powerbase.clock(2300);
    await track.setPower(false);
    // Crossed at 2290 with the power on, told after the power off: the lap counts.
    powerbase.pass(3, 2290);
    // Pushed over the line at 5000 with the power off, told after the power on at 5050: it starts a new lap.
    powerbase.clock(5050);
    await track.setPower(true);
    powerbase.pass(3, 5000);
    powerbase.pass(3, 5700);
    powerbase.pass(3, 6340);

    expect(track.state.laps[2]).toEqual([650, 640, 640]);
  });

  it("counts a lap told late when the power went off and on again meanwhile", async () => {
    powerbase.clock(900);
    await track.setPower(true);
    powerbase.pass(3, 1000);
    powerbase.clock(1700);
    await track.setPower(false);
    powerbase.clock(1750);
    await track.setPower(true);
    // Crossed at 1650, with the power on from 900 to 1700.
    powerbase.pass(3, 1650);

    expect(track.state.laps[2]).toEqual([650]);
  });

  it("does not tell the passes made with the power off, but those told late from before it", async () => {
    const passes: unknown[] = [];
    track.onPass((pass) => passes.push(pass));
    powerbase.clock(900);
    await track.setPower(true);
    powerbase.clock(2300);
    await track.setPower(false);
    // Crossed at 2290, told after the power off: the race gets it.
    powerbase.pass(3, 2290);
    // Put back on the track by hand over the line, with the power off: the race does not get it.
    powerbase.pass(4, 4000);

    expect(passes).toEqual([{ carId: 3, time: 2290 }]);
  });

  it("places a change of the power when its Command is written, not when it is asked for", async () => {
    powerbase.clock(900);
    await track.setPower(true);
    powerbase.pass(3, 1000);
    // The power off waits behind another write, as the profiles: the track keeps its power meanwhile.
    let write: () => void = () => {};
    powerbase.sendCommand = (getPacket) =>
      new Promise((resolve) => {
        write = () => {
          getPacket();
          resolve();
        };
      });
    powerbase.clock(1700);
    const off = track.setPower(false);
    powerbase.clock(1800);
    write();
    await off;
    // Crossed at 1750, before the power off reached the powerbase: the lap counts.
    powerbase.pass(3, 1750);

    expect(track.state.laps[2]).toEqual([750]);
  });

  it("keeps the power the powerbase runs when a Command fails, and places a retry when it succeeds", async () => {
    const passes: unknown[] = [];
    track.onPass((pass) => passes.push(pass));
    powerbase.clock(900);
    const sendCommand = powerbase.sendCommand.bind(powerbase);
    powerbase.sendCommand = () => Promise.reject(new Error("GATT"));
    await track.setPower(true);
    // The power on did not get through: a car crossing meanwhile ran with no power.
    powerbase.pass(3, 1000);
    expect(passes).toEqual([]);

    powerbase.sendCommand = sendCommand;
    powerbase.clock(1100);
    await track.setPower(true);
    powerbase.pass(3, 1200);
    expect(passes).toEqual([{ carId: 3, time: 1200 }]);
  });

  it("tells when a Command did not reach the powerbase", async () => {
    powerbase.sendCommand = () => Promise.reject(new Error("GATT"));
    await track.setPower(true);
    expect(track.state.commandFailed).toBe(true);

    powerbase.sendCommand = () => Promise.resolve();
    await track.setPower(false);
    expect(track.state.commandFailed).toBe(false);
  });

  it("tells a double tap on the lane change button at each change of the powerbase's flag, either way", () => {
    const taps: number[] = [];
    track.onLaneDoubleTap((carId) => taps.push(carId));
    powerbase.doubleTaps(false, false, false);
    powerbase.doubleTaps(false, true, false);
    powerbase.doubleTaps(false, true, false);
    powerbase.doubleTaps(false, true, true);
    powerbase.doubleTaps(false, false, true);
    powerbase.doubleTaps(false, true, false);

    expect(taps).toEqual([2, 3, 2, 2, 3]);
  });

  it("does not take a flag already on after connecting for a double tap", async () => {
    const taps: number[] = [];
    track.onLaneDoubleTap((carId) => taps.push(carId));
    powerbase.doubleTaps(true);
    powerbase.emit("disconnect", undefined);
    await track.connect();
    powerbase.doubleTaps(true);
    powerbase.doubleTaps(true);
    expect(taps).toEqual([]);

    powerbase.doubleTaps(false);
    expect(taps).toEqual([1]);
  });

  it("tells each pass on the line, with its time", async () => {
    await track.setPower(true);
    const passes: unknown[] = [];
    track.onPass((pass) => passes.push(pass));
    powerbase.pass(4, 500);
    powerbase.pass(4, 500);
    powerbase.pass(4, 1100);

    expect(passes).toEqual([
      { carId: 4, time: 500 },
      { carId: 4, time: 1100 },
    ]);
  });
});
