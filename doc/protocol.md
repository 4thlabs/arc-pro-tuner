# BLE protocol of the Scalextric ARC Pro powerbase

This document sums up what is known about the Bluetooth Low Energy protocol of the ARC Pro powerbase (and of the ARC ONE / AIR, which
share the same protocol).

Sources:

- [hrabbit/scalextric-arcpro-api](https://github.com/hrabbit/scalextric-arcpro-api): the **reference lib**. The names
  in `code` in the tables come from its files `constants.py`, `models.py`, `protocol.py` and `client.py`.
- [RazManager/ScalextricArcBleProtocolExplorer](https://github.com/RazManager/ScalextricArcBleProtocolExplorer), to
  test the parameters live.
- The official Scalextric doc, sent on request by `customerservices.uk@scalextric.com`.
- Our measurements on an ARC Pro, with the page's Bluetooth trace (`?debug`, December 2026). They are marked
  **measured**.

The points marked **to verify** have not been confirmed on a real powerbase.

## Vocabulary

The reference lib says "power" for the **powerbase**, not for the track: a powerbase "with no power" is
idle, it no longer drives the cars. **No byte of the known protocol cuts the power to the rails** (measured for
state 0, see [Command](#command-3b0a-write--read-20-bytes)). In this document:

- **powerbase active** / **powerbase idle**: the powerbase passes, or does not pass, the controllers' orders on to the cars;
- **clock**: the powerbase's counter in hundredths of a second, which timestamps the crossings (Slot) and the Throttle
  notifications;
- **power OFF** of the page: powerbase active, power of each car at 0.

## Discovery

| Reference name | Value |
| --- | --- |
| `SCALEXTRIC_ARC_DEVICE_NAME` | Advertised name: `Scalextric ARC` |
| `SCALEXTRIC_ARC_SERVICE_UUID` | Main service: `0x3B08` |

Short UUIDs are written in the standard format: `0000xxxx-0000-1000-8000-00805f9b34fb`.

## Characteristics

| UUID | Reference name | Access | Size | Role |
| --- | --- | --- | --- | --- |
| `3B09` | `THROTTLE_UUID` | notify | 20 B | Controller state and clock |
| `3B0A` | `COMMAND_UUID` | write, read | 20 B | Powerbase mode, power, brake, ghost, rumble, KERS |
| `3B0B` | `SLOT_UUID` | notify | 18 B (20 measured) | Car crossings (lap timing) |
| `3B0C` | `TRACK_UUID` | notify, read | 7 B | Track sensors |
| `3B0D` | `CAR_ID_UUID` | read, write | 1 B | Programming a car's ID |
| `FF01`…`FF06` | `THROTTLE_PROFILE_1_UUID`…`THROTTLE_PROFILE_6_UUID` | write | 4 × 20 B | Trigger curve of each controller |

Other services present:

| UUID | Reference name |
| --- | --- |
| `2A29` | `MANUFACTURER_NAME_UUID` (manufacturer) |
| `2A24` | `MODEL_NUMBER_UUID` (model) |
| `2A27` | `HARDWARE_REVISION_UUID` (hardware revision) |
| `2A26` | `FIRMWARE_REVISION_UUID` (firmware) |
| `2A28` | `SOFTWARE_REVISION_UUID` (software) |
| `2A05` | `SERVICE_CHANGED_UUID` |
| `00001531-1212-efde-1523-785feabcd123` | `DFU_CONTROL_POINT_UUID` (Nordic update) |
| `00001532-1212-efde-1523-785feabcd123` | `DFU_PACKET_UUID` |
| `00001534-1212-efde-1523-785feabcd123` | `DFU_REVISION_UUID` |

**To verify**: the service that holds `FF01`…`FF06`. The reference lib walks through all the services, so it does not
say. In Web Bluetooth the service must be declared in `optionalServices`: the app declares `3B08`, `FF00` and `FFF0`
and logs the services found if the profiles are missing.

All multi-byte values are **little-endian**. Timestamps are in **hundredths of a second**
(`TIMESTAMP_TICKS_PER_SECOND = 100`), all on the same powerbase clock (measured: Throttle and Slot match).

## Throttle (`3B09`, notify, 20 bytes)

Decoded by `decode_throttle`. Reference model: `ThrottleState`, with one `CarThrottle` per car.

| Byte | Reference name | Content |
| --- | --- | --- |
| 0 | `packet_sequence` | Sequence number |
| 1…6 | `CarThrottle` | One controller per byte (cars 1 to 6), see below |
| 7…10 | `timestamp` | Powerbase clock, `uint32` |
| 11 | flags | bit 0 `is_digital` (digital mode), bits 2…7 `lane_change_double_tapped` of cars 1…6 |
| 12 | `pic_version` | PIC version |
| 13 | `base_version` | Powerbase version |
| 14…19 | `controller_version` | Version of each controller; 255 = no controller (`is_connected`: version < 255) |

Controller byte:

| Bits | Reference name | Content |
| --- | --- | --- |
| 0-5 | `value` | Trigger, 0…63 |
| 6 | `brake_button` | Brake button |
| 7 | `lane_change_button` | Lane change button |

Measured:

- About one notification every **300 ms**.
- The timestamp is **0 when the powerbase is idle** (state 0), and it runs in state 3.
- The controller's color is not sent. On the test track, the order is: 1 red, 2 green, 3 blue, 4 yellow,
  5 orange, 6 white.

- `lane_change_double_tapped` is a toggle, not a pulse: it **flips at each double tap** of the car's lane change
  button (`lane_change_button`), and stays as it is until the next one, for seconds (2.4 to 7.8 s in the trace). Each
  double tap flips it once. It is still reported while the power is cut. The page acts on each change of the bit,
  either way; the first notification after connecting only gives its state, as the bit may be 1 after earlier taps.

## Command (`3B0A`, write / read, 20 bytes)

Everything the powerbase applies to the cars, not just a race state. Reference model: `CommandState`
(`command`, plus one `CarCommand` per car), encoded by `encode_command`.

| Byte | Reference name | Content |
| --- | --- | --- |
| 0 | `command` (`CommandType`) | Powerbase mode (see below) |
| 1…6 | `CarCommand` | One car per byte, see below |
| 7…12 | `rumble` | Controller vibration, 0…255 per car |
| 13…18 | `brake` | Brake strength, 0…255 per car |
| 19 | `kers` | KERS mask, bit `n` for car `n+1` |

Car byte (1…6):

| Bits | Reference name | Content |
| --- | --- | --- |
| 0-5 | `power_multiplier` | Max power, 0…63 (`MAX_POWER_MULTIPLIER`) |
| 6 | `power_bit_six` | Unknown |
| 7 | `ghost` | Ghost mode: the car runs without a controller, at the given power |

### Powerbase mode (byte 0)

Byte 0 sets two things: whether the powerbase passes the orders on to the cars, and what its clock does. The reference
names (`CommandType`) say "NO_POWER" for the powerbase idle and "POWER_ON" for the powerbase active.

| Value | Reference name | Powerbase | Clock | Status |
| --- | --- | --- | --- | --- |
| 0 | `NO_POWER_TIMER_STOPPED` | Idle | Stopped, at 0 | **Measured** |
| 1 | `NO_POWER_TIMER_TICKING` | Idle | Running | Not tested |
| 2 | `POWER_ON_RACE_TRIGGER` | Active | Starts at the race start? | Not tested |
| 3 | `POWER_ON_RACING` | Active | Running | **Measured** |
| 4 | `POWER_ON_TIMER_HALT` | Active | Paused | Not tested |
| 5 | `NO_POWER_REBOOT_PIC18` | Idle | ? (reboots the PIC18) | Not tested |

For the untested values, the Powerbase and Clock columns are only a reading of the reference names.

### An idle powerbase does not cut the power

Measured on an ARC Pro, going from state 3 to state 0 and back:

- **In state 0, the powerbase only stops passing the orders on to the cars.** The rails stay powered, and
  each car keeps **the last order received**. A car that was running goes on at the same speed, even with the trigger
  released. The controller's trigger and brake no longer have any effect.
- The powerbase keeps sending the Throttle notifications with the controller positions, but their timestamp is 0.
- Going back to state 3 restarts the transmission: the car takes the order from its controller (if the trigger is released,
  it stops), and the clock starts again from 0.
- A **stopped** car stays stopped in state 0. That is why state 0 seems to cut the power as long as you
  test it with the cars stopped.
- Sending the same state 0 twice in a row changes nothing: it is not a toggle switch.

Hypothesis: the car's decoder keeps the last order so as not to brake on each micro-cut (dirty rail,
braid that skips). This is not verified.

### Stopping the cars

The page stays in **state 3** and sets the **power of each car to 0** (without ghost): the power is a ceiling,
and at 0 the car stops even with the trigger fully pressed (measured). This is the page's "power OFF", used by the yellow flag, the
start lights and the finish. The clock keeps running, which keeps the crossings timestamped.

On connection, the page reads the Command: a state 3 with no power at all (and no ghost) is a power OFF.

### Notes

- The power is a **ceiling applied after the curve** of the controller. In practice, it is better to leave the
  power at 100% (63) and lower the profile's max: you keep the 64 trigger steps over the whole travel. At 0,
  the car does not move (measured).
- **To verify**: the meaning of a brake at 0 (no brake, or default brake?), the real effect of the rumble, the role of
  bit 6.
- **To verify**: whether the powerbase changes mode when it no longer receives a Command regularly.

## Trigger profiles (`FF01`…`FF06`, write)

Reference model: `ThrottleProfile`, encoded by `encode_throttle_profile`. A profile maps each trigger step
(0…63, `THROTTLE_PROFILE_LENGTH = 64`) to an output (0…255). It is sent in 4 writes of 20 bytes
(`THROTTLE_PROFILE_CHUNK_SIZE = 16`, `THROTTLE_PROFILE_PACKET_LENGTH = 20`):

| Byte | Content |
| --- | --- |
| 0 | Chunk index (0…3) |
| 1…16 | 16 profile values (steps `16 × index` to `16 × index + 15`) |
| 17…19 | Zeros |

Factory linear profile (`ThrottleProfile.linear`): `value[i] = 256 × (i + 1) / 64 − 1`, i.e. 3, 7, 11, … 255.

## Slot (`3B0B`, notify, 18 bytes)

Decoded by `decode_slot_packet`, format `<BBIIII`. Reference model: `SlotState`.

| Byte | Reference name | Content |
| --- | --- | --- |
| 0 | `packet_sequence` | Sequence number |
| 1 | `car_id` | Car ID (1…6) |
| 2…5 | `timestamp_start_finish_1` | Last crossing of the finish line, lane 1 |
| 6…9 | `timestamp_start_finish_2` | Last crossing of the finish line, lane 2 |
| 10…13 | `timestamp_pitlane_1` | Last crossing of the pit lane entry, lane 1 |
| 14…17 | `timestamp_pitlane_2` | Last crossing of the pit lane entry, lane 2 |

The lap time (`lap_time`) is the difference between two successive finish timestamps of the same car, on any
lane. The gap between the finish line and the pit lane entry serves as a "speed trap" (`speed_trap`).

Measured:

- The notifications are **20 bytes**: the 18 of the reference, followed by 2 zeros.
- **Only one car per notification**, one notification every **300 ms**, the 6 cars in turn. So each
  car only gets news every **1.8 s**, and a crossing can be reported up to 1.8 s after it
  happened. The page places each crossing at its time on the powerbase clock, not at the time it is reported.
- Each notification repeats the car's last timestamps: a crossing is new when its timestamp changes.

## Track (`3B0C`, notify / read, 7 bytes)

Decoded by `decode_track`, format `<BBBI`. Reference model: `TrackState`.

| Byte | Reference name | Content |
| --- | --- | --- |
| 0 | `packet_sequence` | Sequence number |
| 1 | `track_1` | Poorly documented (power supply, short circuit, track state?) |
| 2 | `track_2` | Poorly documented |
| 3…6 | `timestamp` | Powerbase clock |

Measured: the page subscribes to Track, but received no notification during our sessions.

## Car ID (`3B0D`, read / write, 1 byte)

Reference model: `CarIdState` (`car_id`). You write the ID (1…6) to program into the car placed on the track.

## Connection sequence

What the reference lib (`ScalextricArcClient`) does:

1. Connect and walk through the services.
2. Read the readable characteristics (Device Info, Command, Track, Car ID).
3. Subscribe to Slot, Throttle and Track.
4. Write the Command when the state must change (`send_command`), with acknowledgment.

GATT writes must be done one at a time: the app puts them in a queue.
