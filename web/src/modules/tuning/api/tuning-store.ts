import { buildProfile, type CurveSettings } from "#libs/powerbase";
import { Store } from "#libs/store";
import {
  type CarSettings,
  defaultCars,
  knownPreset,
  presetProfile,
  type Profile,
  sanitizeCars,
  sanitizePresets,
  sanitizeProfile,
  type UserPresets,
} from "#modules/tuning/helpers/car-settings.ts";
import { CUSTOM_PRESET, isBuiltInPreset, USER_PRESET_PREFIX, userPresetName } from "#modules/tuning/helpers/presets.ts";

// The keys of the browser's storage. The profiles' key is that of the first page, before the server kept them: a browser
// that used it finds them again.
const SETTINGS_KEY = "arc-tuner/settings/v1";
const PRESETS_KEY = "arc-tuner/presets/v1";

/** The settings the Command carries, rather than the curve. */
export type DriveKey = "power" | "brake" | "paceSpeed";

export type TuningState = { cars: readonly CarSettings[]; presets: UserPresets };

/**
 * The settings of the 6 cars and the saved profiles, both kept in the browser's storage. The profiles are shared with
 * the other tabs of the page: a change reads them from the storage first, and `storageChanged` takes those of another
 * tab.
 */
export class TuningStore extends Store<TuningState> {
  readonly #storage: Storage;

  constructor(storage: Storage) {
    // A car whose profile is gone keeps its curve, as `custom`.
    const presets = loadPresets(storage);
    const cars = (loadCars(storage) ?? defaultCars()).map((car) => ({ ...car, preset: knownPreset(car.preset, presets) }));
    super({ cars, presets });
    this.#storage = storage;
  }

  /**
   * The storage changed in another tab, at `key` (null: cleared): its profiles are taken. Nothing is written: this
   * tab's cars may be older than those the other tab kept.
   */
  storageChanged(key: string | null) {
    if (key !== null && key !== PRESETS_KEY) return;
    const presets = loadPresets(this.#storage);
    this.setState({ presets, cars: this.state.cars.map((car) => ({ ...car, preset: knownPreset(car.preset, presets) })) });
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
    this.#set(
      {
        presets: { ...loadPresets(this.#storage), [name]: profile },
        cars: this.state.cars.map((c, i) => (i === carId - 1 ? { ...c, preset: USER_PRESET_PREFIX + name } : c)),
      },
      true,
    );
  }

  /** A profile removed: the cars that used it keep their curve, as `custom`. */
  deletePreset(name: string) {
    const { [name]: _removed, ...presets } = loadPresets(this.#storage);
    this.#set(
      { presets, cars: this.state.cars.map((car) => ({ ...car, preset: knownPreset(car.preset, presets) })) },
      true,
    );
  }

  /**
   * An imported file. Its cars replace the 6 cars when it has them. Its profiles join the others (`merge`, theirs win
   * on the same name), or take their place (`replace`).
   */
  importData(
    { presets, cars }: { presets: UserPresets; cars: readonly CarSettings[] | null },
    mode: "merge" | "replace" = "merge",
  ) {
    const next = mode === "replace" ? { ...presets } : { ...loadPresets(this.#storage), ...presets };
    const nextCars = (cars ?? this.state.cars).map((car) => ({ ...car, preset: knownPreset(car.preset, next) }));
    this.#set({ presets: next, cars: nextCars }, true);
  }

  /** Whether the user has anything of their own here: a saved profile, or a car tuned away from the defaults. */
  hasData(): boolean {
    return Object.keys(this.state.presets).length > 0 || JSON.stringify(this.state.cars) !== DEFAULT_CARS_JSON;
  }

  #updateCar(carId: number, update: (car: CarSettings) => CarSettings) {
    this.#setCars(this.state.cars.map((car, i) => (i === carId - 1 ? update(car) : car)));
  }

  #setCars(cars: CarSettings[]) {
    this.#set({ ...this.state, cars });
  }

  /** The profiles are written only when `presetsChanged`: else this tab's copy could replace another tab's newer one. */
  #set(state: TuningState, presetsChanged = false) {
    this.setState(state);
    this.#storage.setItem(SETTINGS_KEY, JSON.stringify({ cars: state.cars }));
    if (presetsChanged) this.#storage.setItem(PRESETS_KEY, JSON.stringify(state.presets));
  }
}

const DEFAULT_CARS_JSON = JSON.stringify(defaultCars());

const copyProfile = ({ deadzone, start, max, curve, values }: Profile): Profile => ({
  deadzone,
  start,
  max,
  curve,
  values: [...values],
});

function loadPresets(storage: Storage): UserPresets {
  try {
    return sanitizePresets(JSON.parse(storage.getItem(PRESETS_KEY) ?? "null"));
  } catch {
    return {};
  }
}

function loadCars(storage: Storage): CarSettings[] | null {
  try {
    return sanitizeCars((JSON.parse(storage.getItem(SETTINGS_KEY) ?? "null") as { cars?: unknown } | null)?.cars);
  } catch {
    // Corrupted storage: fall back to defaults.
    return null;
  }
}
