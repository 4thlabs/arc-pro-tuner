// The Scalextric ARC Pro powerbase: its BLE protocol, throttle curves, lap timing and the Web Bluetooth connection.
// Plain TypeScript, no React.
export { LapTimer, type LapPass } from "./lap-timer.ts";
export { Powerbase, type PowerbaseEvents } from "./powerbase.ts";
export { buildProfile, type CurveSettings } from "./profile.ts";
export {
  CAR_COUNT,
  type CarCommand,
  type CarThrottle,
  CommandState,
  decodeSlot,
  decodeThrottle,
  decodeTrack,
  encodeCommand,
  encodeProfile,
  isPoweredCommand,
  isPoweredState,
  percentToMultiplier,
  PROFILE_LENGTH,
  type SlotPass,
  type ThrottleState,
  TICKS_PER_SECOND,
  type TrackState,
  TRIGGER_MAX,
} from "./protocol.ts";
