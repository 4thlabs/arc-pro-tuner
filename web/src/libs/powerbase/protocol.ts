// The BLE protocol of the Scalextric ARC Pro powerbase: pure encoders and decoders. Reference: doc/protocol.md.

/** A 16-bit Bluetooth UUID in its 128-bit form. */
export const bleUuid = (short: number) => `0000${short.toString(16).padStart(4, "0")}-0000-1000-8000-00805f9b34fb`;

export const UUID = {
  service: bleUuid(0x3b08),
  throttle: bleUuid(0x3b09),
  command: bleUuid(0x3b0a),
  slot: bleUuid(0x3b0b),
  track: bleUuid(0x3b0c),
  /** FF01..FF06, the throttle profile of car 1..6. */
  profile: (carId: number) => bleUuid(0xff00 + carId),
} as const;

/**
 * Services Web Bluetooth is allowed to open. The FF0x profile characteristics are not confirmed to live in 0x3B08, so
 * two common vendor services are listed too.
 */
export const OPTIONAL_SERVICES: BluetoothServiceUUID[] = [UUID.service, "device_information", bleUuid(0xff00), bleUuid(0xfff0)];

export const CAR_COUNT = 6;
/** The highest trigger notch, and the highest power multiplier. */
export const TRIGGER_MAX = 63;
/** A throttle profile maps each of the 64 notches to an output, 0..255. */
export const PROFILE_LENGTH = 64;
const PROFILE_CHUNK = 16;
const PACKET_LENGTH = 20;
/** Powerbase timestamps are in hundredths of a second. */
export const TICKS_PER_SECOND = 100;
/** The controller version byte when no controller is plugged in. */
const NO_CONTROLLER = 255;
const GHOST_BIT = 0x80;

/** Byte 0 of the Command: the race state. */
export const CommandState = {
  NO_POWER: 0,
  NO_POWER_TIMER: 1,
  START: 2,
  RACING: 3,
  PAUSED: 4,
  REBOOT: 5,
} as const;
export type CommandState = (typeof CommandState)[keyof typeof CommandState];

/**
 * Whether the powerbase passes the controllers on to the cars in this race state. In the others, it no longer sends the
 * cars any order: the rails keep their power and each car keeps the last order it had, its speed included.
 */
export const isPoweredState = (state: number) => state >= CommandState.START && state <= CommandState.PAUSED;

/**
 * Whether a Command, as the powerbase gives it back, lets a car run: a powered state, and a car with some power or a
 * pace car. The page's power off is the racing state with no power for any car, which stops the cars.
 */
export function isPoweredCommand(view: DataView): boolean {
  if (view.byteLength < 1 + CAR_COUNT || !isPoweredState(view.getUint8(0))) return false;
  for (let i = 0; i < CAR_COUNT; i++) {
    const byte = view.getUint8(1 + i);
    if ((byte & GHOST_BIT) !== 0 || (byte & TRIGGER_MAX) !== 0) return true;
  }
  return false;
}

/** What the Command sets for one car. */
export type CarCommand = {
  /** Power cap, in percent. */
  power: number;
  /** Brake strength, 0..255. */
  brake: number;
  /** Speed of the car as a pace car, in percent. */
  paceSpeed: number;
  /** The powerbase drives the car alone (ghost mode), at paceSpeed. */
  pace: boolean;
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Power in percent (0..100) to the 6-bit power multiplier (0..63). */
export const percentToMultiplier = (percent: number) => Math.round((clamp(percent, 0, 100) * TRIGGER_MAX) / 100);

/** 20-byte Command payload: [state, power x6, rumble x6, brake x6, kers mask]. */
export function encodeCommand(state: CommandState, cars: readonly CarCommand[]): Uint8Array<ArrayBuffer> {
  const packet = new Uint8Array(PACKET_LENGTH);
  packet[0] = state;
  cars.slice(0, CAR_COUNT).forEach((car, i) => {
    // Bits 0-5 power, bit 6 unknown (kept off), bit 7 ghost.
    packet[1 + i] = car.pace ? GHOST_BIT | percentToMultiplier(car.paceSpeed) : percentToMultiplier(car.power);
    packet[7 + i] = 0; // rumble
    packet[13 + i] = clamp(Math.round(car.brake), 0, 255);
  });
  packet[19] = 0; // KERS mask
  return packet;
}

/** 64 profile values to four 20-byte packets: [chunk index, 16 values, 3 bytes padding]. */
export function encodeProfile(values: readonly number[]): Uint8Array<ArrayBuffer>[] {
  const packets = [];
  for (let chunk = 0; chunk < PROFILE_LENGTH / PROFILE_CHUNK; chunk++) {
    const packet = new Uint8Array(PACKET_LENGTH);
    packet[0] = chunk;
    packet.set(values.slice(chunk * PROFILE_CHUNK, (chunk + 1) * PROFILE_CHUNK), 1);
    packets.push(packet);
  }
  return packets;
}

/** One controller, from a Throttle notification. */
export type CarThrottle = {
  /** Trigger notch, 0..63. */
  trigger: number;
  /** Brake button pressed. */
  brake: boolean;
  /** Lane change button pressed. */
  lane: boolean;
  /** Flipped by the powerbase at each double tap on the lane change button, and kept until the next. */
  laneDoubleTap: boolean;
  controllerVersion: number;
  /** A controller is plugged in. */
  present: boolean;
};

export type ThrottleState = {
  sequence: number;
  timestamp: number;
  digital: boolean;
  picVersion: number;
  baseVersion: number;
  cars: CarThrottle[];
};

/** 20-byte Throttle notification. */
export function decodeThrottle(view: DataView): ThrottleState {
  const flags = view.getUint8(11);
  const cars: CarThrottle[] = [];
  for (let i = 0; i < CAR_COUNT; i++) {
    const byte = view.getUint8(1 + i);
    const controllerVersion = view.getUint8(14 + i);
    cars.push({
      trigger: byte & 0x3f,
      brake: Boolean(byte & 0x40),
      lane: Boolean(byte & 0x80),
      laneDoubleTap: Boolean(flags & (1 << (2 + i))),
      controllerVersion,
      present: controllerVersion !== NO_CONTROLLER,
    });
  }
  return {
    sequence: view.getUint8(0),
    timestamp: view.getUint32(7, true),
    digital: Boolean(flags & 0x01),
    picVersion: view.getUint8(12),
    baseVersion: view.getUint8(13),
    cars,
  };
}

/** A car crossed the finish line or the pit lane sensor: the last time on each lane. */
export type SlotPass = {
  sequence: number;
  carId: number;
  /** Last finish line pass on lane 1 and lane 2, in ticks (0: none). */
  finish: [number, number];
  /** Last pit lane pass on lane 1 and lane 2, in ticks (0: none). */
  pit: [number, number];
};

/** 18-byte Slot notification. */
export function decodeSlot(view: DataView): SlotPass {
  return {
    sequence: view.getUint8(0),
    carId: view.getUint8(1),
    finish: [view.getUint32(2, true), view.getUint32(6, true)],
    pit: [view.getUint32(10, true), view.getUint32(14, true)],
  };
}

/** 7-byte Track notification: two undocumented track values. */
export type TrackState = {
  sequence: number;
  track1: number;
  track2: number;
  timestamp: number;
};

export function decodeTrack(view: DataView): TrackState {
  return {
    sequence: view.getUint8(0),
    track1: view.getUint8(1),
    track2: view.getUint8(2),
    timestamp: view.getUint32(3, true),
  };
}
