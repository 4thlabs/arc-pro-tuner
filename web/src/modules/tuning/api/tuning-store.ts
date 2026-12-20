import { buildProfile, type CurveSettings } from "#libs/powerbase";
import type { PersonalStorage, ProfileRecord } from "#libs/storage";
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

/** What the tuning store uses of the personal storage: a fake in the tests can drive when the profiles come in. */
export type TuningStorage = Pick<
  PersonalStorage,
  "profiles" | "setting" | "putProfile" | "deleteProfile" | "putSetting" | "watchProfiles"
>;

/** What the page read from the storage before it starts, unchecked. */
export type TuningData = { profiles: readonly ProfileRecord[]; cars: unknown };

/**
 * The settings of the 6 cars and the user's saved profiles, kept in the personal storage (IndexedDB). The page reads
 * them before it starts; each change is written in the background, and a write that fails is logged. The profiles are
 * shared with the other tabs of the page: those another tab saves or removes come in by themselves. The built-in
 * presets are in the code, never stored.
 */
export class TuningStore extends Store<TuningState> {
  readonly #storage: TuningStorage;
  readonly #log: EventLog;
  readonly #stopWatching: () => void;
  /** A write failed: the next ones are not logged, the first error said it all. */
  #writeFailed = false;
  /**
   * The profiles this tab saved (a profile) or removed (null) that the storage has not shown back yet. Profiles read
   * before the write landed may come in: until the write is done, this tab's change wins over them. Once it is done,
   * what comes in is read after it (liveQuery reads again after each write), so it wins, even if another tab changed
   * the profile since.
   */
  readonly #pending = new Map<string, { profile: Profile | null; written: boolean }>();

  constructor({ profiles, cars }: TuningData, storage: TuningStorage, log: EventLog) {
    const presets = presetsOf(profiles);
    super({ presets, cars: withKnownPresets(sanitizeCars(cars) ?? defaultCars(), presets) });
    this.#storage = storage;
    this.#log = log;
    // A car whose profile is gone keeps its curve, as `custom`. Nothing is written: this tab's cars may be older than
    // those another tab kept.
    this.#stopWatching = storage.watchProfiles(
      (records) => this.#takeProfiles(presetsOf(records)),
      (error) => log.add(`Profiles of the other tabs not followed: ${messageOf(error)}`, "error"),
    );
  }

  /** Reads the profiles and the cars again from the storage, after an import wrote them. */
  async reload() {
    const [profiles, cars] = await Promise.all([this.#storage.profiles(), this.#storage.setting(CARS_SETTING)]);
    const presets = presetsOf(profiles);
    this.setState({ presets, cars: withKnownPresets(sanitizeCars(cars) ?? this.state.cars, presets) });
  }

  /** Stops following the other tabs: tests stop theirs. */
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

  /** Power, brake or pace speed. */
  setDrive(carId: number, key: DriveKey, value: number) {
    this.#updateCar(carId, (car) => ({ ...car, [key]: value }));
  }

  /** A curve setting: the curve is built again, and is custom from now on. */
  setCurve(carId: number, key: keyof CurveSettings, value: number) {
    this.#updateCar(carId, (car) => {
      const next = { ...car, [key]: value, preset: CUSTOM_PRESET };
      return { ...next, values: buildProfile(next) };
    });
  }

  /** A curve drawn by hand. */
  setValues(carId: number, values: readonly number[]) {
    this.#updateCar(carId, (car) => ({ ...car, values: [...values], preset: CUSTOM_PRESET }));
  }

  /** A built-in preset, `user:<name>`, or `custom` (which changes nothing but the label). */
  applyPreset(carId: number, preset: string) {
    const name = userPresetName(preset);
    const profile = name !== null ? this.state.presets[name] : isBuiltInPreset(preset) ? presetProfile(preset) : null;
    this.#updateCar(carId, (car) => (profile ? { ...car, ...copyProfile(profile), preset } : { ...car, preset }));
  }

  /** Whether a saved profile `name` exists with another curve than car `carId`'s: saving would replace it. */
  wouldReplace(name: string, carId: number): boolean {
    const existing = Object.hasOwn(this.state.presets, name) ? this.state.presets[name] : undefined;
    const car = this.state.cars[carId - 1];
    return Boolean(existing && car && existing.values.some((v, i) => v !== car.values[i]));
  }

  /** Car `carId`'s curve, saved under `name`: the car uses it from now on. */
  savePreset(carId: number, name: string) {
    const profile = this.profileOf(carId);
    if (!profile) return;
    this.setState({
      presets: { ...this.state.presets, [name]: profile },
      cars: this.state.cars.map((c, i) => (i === carId - 1 ? { ...c, preset: USER_PRESET_PREFIX + name } : c)),
    });
    this.#writeProfile(name, profile, this.#storage.putProfile({ ...profile, name }));
    this.#writeCars();
  }

  /** A profile removed: the cars that used it keep their curve, as `custom`. */
  deletePreset(name: string) {
    const { [name]: _removed, ...presets } = this.state.presets;
    this.setState({ presets, cars: withKnownPresets(this.state.cars, presets) });
    this.#writeProfile(name, null, this.#storage.deleteProfile(name));
    this.#writeCars();
  }

  /** Whether the user has anything of their own here: a saved profile, or a car tuned away from the defaults. */
  hasData(): boolean {
    return Object.keys(this.state.presets).length > 0 || JSON.stringify(this.state.cars) !== DEFAULT_CARS_JSON;
  }

  #takeProfiles(read: UserPresets) {
    const presets = { ...read };
    for (const [name, { profile, written }] of this.#pending) {
      const shown = Object.hasOwn(read, name) ? read[name] : undefined;
      if (written || (profile === null ? shown === undefined : sameProfile(shown, profile))) {
        this.#pending.delete(name);
      } else if (profile === null) {
        delete presets[name];
      } else {
        presets[name] = profile;
      }
    }
    this.setState({ presets, cars: withKnownPresets(this.state.cars, presets) });
  }

  #writeProfile(name: string, profile: Profile | null, written: Promise<void>) {
    const pending = { profile, written: false };
    this.#pending.set(name, pending);
    this.#write(
      written.then(
        () => {
          pending.written = true;
        },
        (error: unknown) => {
          // A write that failed will never show: the storage's profiles are right again.
          if (this.#pending.get(name) === pending) this.#pending.delete(name);
          throw error;
        },
      ),
    );
  }

  #updateCar(carId: number, update: (car: CarSettings) => CarSettings) {
    this.setState({ ...this.state, cars: this.state.cars.map((car, i) => (i === carId - 1 ? update(car) : car)) });
    this.#writeCars();
  }

  #writeCars() {
    this.#write(this.#storage.putSetting(CARS_SETTING, this.state.cars));
  }

  /** IndexedDB runs the writes in the order they were made: a slider moved fast ends on its last value. */
  #write(written: Promise<void>) {
    written.catch((error: unknown) => {
      if (this.#writeFailed) return;
      this.#writeFailed = true;
      this.#log.add(`Settings not saved in this browser: ${messageOf(error)}`, "error");
    });
  }
}

const DEFAULT_CARS_JSON = JSON.stringify(defaultCars());

const sameProfile = (a: Profile | undefined, b: Profile) => a !== undefined && JSON.stringify(a) === JSON.stringify(b);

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
