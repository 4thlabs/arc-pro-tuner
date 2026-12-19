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

// The keys of the first page's storage: the settings of a browser that used it are kept. Its profiles move to the
// server, once: see `legacyPresets`.
const SETTINGS_KEY = "arc-tuner/settings/v1";
const PRESETS_KEY = "arc-tuner/presets/v1";

/** The settings the Command carries, rather than the curve. */
export type DriveKey = "power" | "brake" | "paceSpeed";

export type TuningState = { cars: readonly CarSettings[]; presets: UserPresets };

/**
 * The settings of the 6 cars, kept in the browser's storage, and the saved profiles, a copy of the server's: the page
 * saves them there first, then here.
 */
export class TuningStore extends Store<TuningState> {
  readonly #storage: Storage;

  constructor(storage: Storage) {
    // A car's `user:<name>` waits for the server's profiles, which `setPresets` gives.
    const cars = (loadCars(storage) ?? defaultCars()).map((car) =>
      userPresetName(car.preset) !== null ? car : { ...car, preset: knownPreset(car.preset, {}) },
    );
    super({ cars, presets: {} });
    this.#storage = storage;
  }

  /** The server's profiles: a car whose profile is no longer there keeps its curve, as `custom`. */
  setPresets(presets: UserPresets) {
    this.#set({ presets, cars: this.state.cars.map((car) => ({ ...car, preset: knownPreset(car.preset, presets) })) });
  }

  /** The curve of car `carId`, to save. */
  profileOf(carId: number): Profile | null {
    const car = this.state.cars[carId - 1];
    return car ? sanitizeProfile(car) : null;
  }

  /** The profiles the first page kept in this browser, which the server does not have yet. */
  legacyPresets(): UserPresets {
    try {
      return sanitizePresets(JSON.parse(this.#storage.getItem(PRESETS_KEY) ?? "null"));
    } catch {
      return {};
    }
  }

  /** Once they are on the server. */
  forgetLegacyPresets() {
    this.#storage.removeItem(PRESETS_KEY);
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

  /** Car `carId`'s curve, saved on the server under `name`: the car uses it from now on. */
  savePreset(carId: number, name: string, profile: Profile | null = this.profileOf(carId)) {
    const car = this.state.cars[carId - 1];
    if (!car || !profile) return;
    const presets = { ...this.state.presets, [name]: profile };
    // The curve may have moved while the profile was sent: the car is named after it only if it is still that curve.
    const same = JSON.stringify(sanitizeProfile(car)) === JSON.stringify(profile);
    this.#set({
      presets,
      cars: same
        ? this.state.cars.map((c, i) => (i === carId - 1 ? { ...c, preset: USER_PRESET_PREFIX + name } : c))
        : this.state.cars,
    });
  }

  /** A profile removed from the server: the cars that used it keep their curve, as `custom`. */
  deletePreset(name: string) {
    const { [name]: _removed, ...presets } = this.state.presets;
    this.#set({ presets, cars: this.state.cars.map((car) => ({ ...car, preset: knownPreset(car.preset, presets) })) });
  }

  /** An imported file, its profiles saved on the server: they join the others, its cars replace the 6 cars when it has them. */
  importData({ presets, cars }: { presets: UserPresets; cars: readonly CarSettings[] | null }) {
    const merged = { ...this.state.presets, ...presets };
    const nextCars = (cars ?? this.state.cars).map((car) => ({ ...car, preset: knownPreset(car.preset, merged) }));
    this.#set({ presets: merged, cars: nextCars });
  }

  #updateCar(carId: number, update: (car: CarSettings) => CarSettings) {
    this.#setCars(this.state.cars.map((car, i) => (i === carId - 1 ? update(car) : car)));
  }

  #setCars(cars: CarSettings[]) {
    this.#set({ ...this.state, cars });
  }

  #set(state: TuningState) {
    this.setState(state);
    this.#storage.setItem(SETTINGS_KEY, JSON.stringify({ cars: state.cars }));
  }
}

const copyProfile = ({ deadzone, start, max, curve, values }: Profile): Profile => ({
  deadzone,
  start,
  max,
  curve,
  values: [...values],
});

function loadCars(storage: Storage): CarSettings[] | null {
  try {
    return sanitizeCars((JSON.parse(storage.getItem(SETTINGS_KEY) ?? "null") as { cars?: unknown } | null)?.cars);
  } catch {
    // Corrupted storage: fall back to defaults.
    return null;
  }
}
