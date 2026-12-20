import { buildProfile, type CurveSettings } from "#libs/powerbase";
import type { PersonalStorage, ProfileRecord, StorageWriter } from "#libs/storage";
import { Store } from "#libs/store";
import type { EventLog } from "#modules/common/api/event-log.ts";
import {
  type CarSettings,
  defaultCars,
  knownPreset,
  type Profile,
  presetProfile,
  presetsOf,
  sanitizeCars,
  sanitizeProfile,
  type UserPresets,
} from "#modules/tuning/helpers/car-settings.ts";
import { CUSTOM_PRESET, isBuiltInPreset, USER_PRESET_PREFIX, userPresetName } from "#modules/tuning/helpers/presets.ts";

/** The key of the 6 cars' settings in the storage. */
export const CARS_SETTING = "cars";

/** The settings the Command carries, rather than the curve. */
export type DriveKey = "power" | "brake" | "paceSpeed";

export type TuningState = { cars: readonly CarSettings[]; presets: UserPresets };

/**
 * The settings of the 6 cars and the user's saved profiles. They are kept in the personal storage (IndexedDB), their
 * only copy: the state is what the storage holds, shown as it changes (from this tab, an import or another tab). Each
 * method writes its change to the storage, from what the storage holds, and shows what the storage then holds, read
 * in the same transaction. A change that cannot be written is not shown, and is logged. The built-in presets are in
 * the code, never stored.
 */
export class TuningStore extends Store<TuningState> {
  readonly #storage: PersonalStorage;
  readonly #log: EventLog;
  readonly #stopWatching: () => void;
  /** A write failed: the next ones are not logged, the first error said it all. */
  #writeFailed = false;
  /** Settles once the state holds what the storage keeps, or the storage could not be read. */
  readonly ready: Promise<void>;
  /** The changes being written. */
  readonly #writing = new Set<Promise<boolean>>();

  constructor(storage: PersonalStorage, log: EventLog) {
    super({ presets: {}, cars: defaultCars() });
    this.#storage = storage;
    this.#log = log;
    let loaded = () => {};
    this.ready = new Promise((resolve) => (loaded = resolve));
    this.#stopWatching = storage.watch(
      () => readKept(storage),
      (kept) => {
        this.#show(kept);
        loaded();
      },
      (error) => {
        log.add(`Settings not read, nothing will be kept: ${messageOf(error)}`, "error");
        loaded();
      },
    );
  }

  /** Settles once the changes made so far are written (or could not be): the state then shows them. */
  async settled(): Promise<void> {
    await Promise.all(this.#writing);
  }

  /** Stops showing the storage's changes: tests stop theirs. */
  close() {
    this.#stopWatching();
  }

  /** The curve of car `carId`, to save. */
  profileOf(carId: number): Profile | null {
    const car = this.state.cars[carId - 1];
    return car ? sanitizeProfile(car) : null;
  }

  /** Power, brake and pace speed of the 6 cars, for the Command. */
  drives(): Pick<CarSettings, DriveKey>[] {
    return this.state.cars.map(({ power, brake, paceSpeed }) => ({ power, brake, paceSpeed }));
  }

  /** Whether a saved profile `name` exists with another curve than car `carId`'s: saving would replace it. */
  wouldReplace(name: string, carId: number): boolean {
    const existing = Object.hasOwn(this.state.presets, name) ? this.state.presets[name] : undefined;
    const car = this.state.cars[carId - 1];
    return Boolean(existing && car && existing.values.some((v, i) => v !== car.values[i]));
  }

  /** Power, brake or pace speed. */
  setDrive(carId: number, key: DriveKey, value: number): Promise<boolean> {
    return this.#updateCar(carId, (car) => ({ ...car, [key]: value }));
  }

  /** A curve setting: the curve is built again, and is custom from now on. */
  setCurve(carId: number, key: keyof CurveSettings, value: number): Promise<boolean> {
    return this.#updateCar(carId, (car) => {
      const next = { ...car, [key]: value, preset: CUSTOM_PRESET };
      return { ...next, values: buildProfile(next) };
    });
  }

  /** A curve drawn by hand. */
  setValues(carId: number, values: readonly number[]): Promise<boolean> {
    return this.#updateCar(carId, (car) => ({ ...car, values: [...values], preset: CUSTOM_PRESET }));
  }

  /** A built-in preset, `user:<name>`, or `custom` (which changes nothing but the label). */
  applyPreset(carId: number, preset: string): Promise<boolean> {
    return this.#change(async (writer) => {
      const name = userPresetName(preset);
      const saved = name !== null ? presetsOf(await writer.profiles())[name] : undefined;
      const profile = saved ?? (isBuiltInPreset(preset) ? presetProfile(preset) : null);
      await writeCars(writer, (car, id) => {
        if (id !== carId) return car;
        return profile ? { ...car, ...copyProfile(profile), preset } : { ...car, preset };
      });
    });
  }

  /** Car `carId`'s curve, saved under `name`: the car uses it from now on. Resolves to whether it was written. */
  savePreset(carId: number, name: string): Promise<boolean> {
    return this.#change(async (writer) => {
      const car = (await readCars(writer))[carId - 1];
      if (!car) return;
      await writer.putProfile({ ...sanitizeProfile(car), name });
      await writeCars(writer, (c, id) => (id === carId ? { ...c, preset: USER_PRESET_PREFIX + name } : c));
    }, `Profile “${name}” not saved`);
  }

  /** A profile removed: the cars that used it keep their curve, as `custom`. Resolves to whether it was written. */
  deletePreset(name: string): Promise<boolean> {
    return this.#change(async (writer) => {
      await writer.deleteProfile(name);
      const removed = USER_PRESET_PREFIX + name;
      await writeCars(writer, (car) => (car.preset === removed ? { ...car, preset: CUSTOM_PRESET } : car));
    }, `Profile “${name}” not removed`);
  }

  #updateCar(carId: number, update: (car: CarSettings) => CarSettings): Promise<boolean> {
    return this.#change((writer) => writeCars(writer, (car, id) => (id === carId ? update(car) : car)));
  }

  /**
   * Writes a change; resolves to whether it was written. IndexedDB runs the changes in the order they were made: a
   * slider moved fast ends on its last value. A failure is logged: each time with `failure` (a profile, which the
   * user asked for once), else the first time only (a slider sends many).
   */
  #change(change: (writer: StorageWriter) => Promise<void>, failure?: string): Promise<boolean> {
    const written = this.#write(change, failure);
    this.#writing.add(written);
    void written.then(() => this.#writing.delete(written));
    return written;
  }

  /** What the storage keeps: a car whose profile is gone keeps its curve, as `custom`. */
  #show({ profiles, cars }: Kept) {
    const presets = presetsOf(profiles);
    this.setState({ presets, cars: withKnownPresets(sanitizeCars(cars) ?? defaultCars(), presets) });
  }

  async #write(change: (writer: StorageWriter) => Promise<void>, failure?: string): Promise<boolean> {
    try {
      this.#show(
        await this.#storage.update(async (writer) => {
          await change(writer);
          return readKept(writer);
        }),
      );
      return true;
    } catch (error) {
      if (failure) {
        this.#log.add(`${failure}: ${messageOf(error)}`, "error");
      } else if (!this.#writeFailed) {
        this.#writeFailed = true;
        this.#log.add(`Settings not saved in this browser: ${messageOf(error)}`, "error");
      }
      return false;
    }
  }
}

/** What the store shows, as the storage keeps it, unchecked. */
type Kept = { profiles: ProfileRecord[]; cars: unknown };

const readKept = async (storage: Pick<StorageWriter, "profiles" | "setting">): Promise<Kept> => ({
  profiles: await storage.profiles(),
  cars: await storage.setting(CARS_SETTING),
});

const readCars = async (writer: StorageWriter) => sanitizeCars(await writer.setting(CARS_SETTING)) ?? defaultCars();

/** Writes the 6 cars, each changed by `update` (given the car and its id, from 1), from those kept. */
async function writeCars(writer: StorageWriter, update: (car: CarSettings, carId: number) => CarSettings) {
  const cars = await readCars(writer);
  await writer.putSetting(
    CARS_SETTING,
    cars.map((car, i) => update(car, i + 1)),
  );
}

const withKnownPresets = (cars: readonly CarSettings[], presets: UserPresets): CarSettings[] =>
  cars.map((car) => ({ ...car, preset: knownPreset(car.preset, presets) }));

const copyProfile = ({ deadzone, start, max, curve, values }: Profile): Profile => ({
  deadzone,
  start,
  max,
  curve,
  values: [...values],
});

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
