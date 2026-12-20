import { describe, expect, it } from "vitest";
import {
  type CarCommand,
  CommandState,
  decodeSlot,
  decodeThrottle,
  decodeTrack,
  encodeCommand,
  encodeProfile,
  isPoweredCommand,
  isPoweredState,
  percentToMultiplier,
} from "./protocol.ts";

const car = (overrides: Partial<CarCommand> = {}): CarCommand => ({
  power: 100,
  brake: 0,
  paceSpeed: 30,
  pace: false,
  ...overrides,
});

const view = (bytes: number[]) => new DataView(new Uint8Array(bytes).buffer);

describe("encodeCommand", () => {
  it("writes the state, the power, the brake and nothing else", () => {
    const packet = encodeCommand(CommandState.RACING, [car(), car({ power: 50, brake: 300 }), car(), car(), car(), car()]);

    expect(packet).toHaveLength(20);
    expect(packet[0]).toBe(3);
    expect([...packet.slice(1, 7)]).toEqual([63, 32, 63, 63, 63, 63]);
    expect([...packet.slice(7, 13)]).toEqual([0, 0, 0, 0, 0, 0]);
    expect(packet[14]).toBe(255);
    expect(packet[19]).toBe(0);
  });

  it("sets the ghost bit and the pace speed for a pace car", () => {
    const packet = encodeCommand(CommandState.RACING, [car({ pace: true }), car({ pace: true, paceSpeed: 100 })]);

    expect(packet[1]).toBe(0x80 | 19);
    expect(packet[2]).toBe(0x80 | 63);
  });
});

describe("percentToMultiplier", () => {
  it("maps 0..100 to 0..63, clamped", () => {
    expect([-5, 0, 50, 100, 150].map(percentToMultiplier)).toEqual([0, 0, 32, 63, 63]);
  });
});

describe("encodeProfile", () => {
  it("splits 64 values into four indexed packets of 16", () => {
    const values = Array.from({ length: 64 }, (_, i) => i);
    const packets = encodeProfile(values);

    expect(packets).toHaveLength(4);
    expect(packets[2]?.[0]).toBe(2);
    expect([...(packets[2]?.slice(1, 17) ?? [])]).toEqual(values.slice(32, 48));
    expect([...(packets[2]?.slice(17) ?? [])]).toEqual([0, 0, 0]);
  });
});

describe("decodeThrottle", () => {
  it("reads the trigger, the buttons and whether a controller is plugged in", () => {
    // seq, cars 1..6, timestamp, flags, pic, base, controller versions 1..6
    const state = decodeThrottle(
      view([7, 0x3f | 0x40, 0x80 | 10, 0, 0, 0, 0, 0x10, 0x27, 0, 0, 0x01, 4, 5, 1, 255, 1, 255, 255, 255]),
    );

    expect(state.sequence).toBe(7);
    expect(state.timestamp).toBe(10000);
    expect(state.digital).toBe(true);
    expect(state.cars[0]).toEqual({
      trigger: 63,
      brake: true,
      lane: false,
      laneDoubleTap: false,
      controllerVersion: 1,
      present: true,
    });
    expect(state.cars[1]).toMatchObject({ trigger: 10, brake: false, lane: true, present: false });
    expect(state.cars[2]?.present).toBe(true);
  });

  it("reads the double taps on the lane change button, one flag bit per car", () => {
    // bit 0 digital, bit 3 car 2, bit 7 car 6
    const state = decodeThrottle(view([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x89, 0, 0, 1, 1, 1, 1, 1, 1]));

    expect(state.digital).toBe(true);
    expect(state.cars.map((car) => car.laneDoubleTap)).toEqual([false, true, false, false, false, true]);
  });
});

describe("decodeSlot", () => {
  it("reads the car and its last finish and pit times", () => {
    const pass = decodeSlot(view([1, 3, 0xe8, 0x03, 0, 0, 0, 0, 0, 0, 0xd0, 0x07, 0, 0, 0, 0, 0, 0]));

    expect(pass).toEqual({ sequence: 1, carId: 3, finish: [1000, 0], pit: [2000, 0] });
  });
});

describe("decodeTrack", () => {
  it("reads the two track values and the timestamp", () => {
    expect(decodeTrack(view([9, 1, 2, 0x64, 0, 0, 0]))).toEqual({ sequence: 9, track1: 1, track2: 2, timestamp: 100 });
  });
});

describe("isPoweredState", () => {
  it("is true from the start to the pause", () => {
    expect([0, 1, 2, 3, 4, 5].map(isPoweredState)).toEqual([false, false, true, true, true, false]);
  });
});

describe("isPoweredCommand", () => {
  const command = (...bytes: number[]) => view([...bytes, ...Array(20 - bytes.length).fill(0)]);

  it("is true in a powered state with a car that has power, or a pace car", () => {
    expect(isPoweredCommand(command(3, 0x39, 0x3f, 0x3f, 0x3f, 0x3f, 0x3f))).toBe(true);
    expect(isPoweredCommand(command(3, 0, 0, 0x80))).toBe(true);
  });

  it("is false in the page's power off, the racing state with no power, and in the no-power states", () => {
    expect(isPoweredCommand(command(3, 0, 0, 0, 0, 0, 0))).toBe(false);
    expect(isPoweredCommand(command(0, 0x3f, 0x3f, 0x3f, 0x3f, 0x3f, 0x3f))).toBe(false);
    expect(isPoweredCommand(command(0))).toBe(false);
  });
});
