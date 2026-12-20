import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, describe, expect, it } from "vitest";
import { buildProfile } from "#libs/powerbase";
import { PersonalStorage } from "#libs/storage";
import { EventLog } from "#modules/common/api/event-log.ts";
import { CARS_SETTING, TuningStore } from "#modules/tuning/api/tuning-store.ts";

const opened: PersonalStorage[] = [];
afterEach(() => {
  for (const storage of opened.splice(0)) storage.close();
});

/** A storage on an IndexedDB of its own, empty. */
function openStorage() {
  const storage = new PersonalStorage({ indexedDB: new IDBFactory(), IDBKeyRange });
  opened.push(storage);
  return storage;
}

/** A tuning store as the page creates it: what the storage keeps, read first. */
async function loadTuning(storage: PersonalStorage, log = new EventLog()) {
  const [profiles, cars] = await Promise.all([storage.profiles(), storage.setting(CARS_SETTING)]);
  return new TuningStore({ profiles, cars }, storage, log);
}

/** Waits for the writes in the background to reach the storage. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe("TuningStore", () => {
  it("starts from the settings and profiles it was given", async () => {
    const storage = openStorage();
    const cars = Array.from({ length: 6 }, (_, i) => ({ power: 50 + i, brake: 10, preset: "soft" }));
    await storage.putSetting(CARS_SETTING, cars);
    await storage.putProfile({ name: "Rain", max: 60 });

    const tuning = await loadTuning(storage);

    expect(tuning.state.cars[2]).toMatchObject({ power: 52, brake: 10, paceSpeed: 30, preset: "soft" });
    expect(tuning.state.presets.Rain).toMatchObject({ max: 60 });
  });

  it("builds the curve again and marks it custom when a setting moves", async () => {
    const tuning = await loadTuning(openStorage());
    tuning.setCurve(1, "max", 50);

    const car = tuning.state.cars[0];
    expect(car?.preset).toBe("custom");
    expect(car?.values).toEqual(buildProfile({ deadzone: 0, start: 0, max: 50, curve: 1 }));
  });

  it("keeps the curve of a deleted profile on the cars that used it, as custom", async () => {
    const tuning = await loadTuning(openStorage());
    tuning.setCurve(1, "curve", 2);
    tuning.savePreset(1, "Evening");
    tuning.applyPreset(2, "user:Evening");

    expect(tuning.state.cars[1]?.curve).toBe(2);

    tuning.deletePreset("Evening");

    expect(tuning.state.cars.map((car) => car.preset).slice(0, 2)).toEqual(["custom", "custom"]);
    expect(tuning.state.cars[1]?.curve).toBe(2);
  });

  it("says when saving would replace another curve", async () => {
    const tuning = await loadTuning(openStorage());
    tuning.savePreset(1, "A");

    expect(tuning.wouldReplace("A", 2)).toBe(false);
    tuning.setCurve(2, "max", 40);
    expect(tuning.wouldReplace("A", 2)).toBe(true);
  });

  it("keeps the cars and the profiles in storage", async () => {
    const storage = openStorage();
    const tuning = await loadTuning(storage);
    tuning.setDrive(3, "paceSpeed", 45);
    tuning.savePreset(3, "Slow");
    await settle();

    const reloaded = await loadTuning(storage);
    expect(reloaded.state.cars[2]).toMatchObject({ paceSpeed: 45, preset: "user:Slow" });
    expect(Object.keys(reloaded.state.presets)).toEqual(["Slow"]);
  });

  it("logs, once, the writes the storage refuses", async () => {
    const storage = openStorage();
    const log = new EventLog();
    const tuning = await loadTuning(storage, log);
    storage.close();

    tuning.setDrive(1, "power", 80);
    tuning.setDrive(1, "power", 81);
    await settle();

    expect(log.state.filter((entry) => entry.level === "error")).toHaveLength(1);
    expect(tuning.state.cars[0]?.power).toBe(81);
  });

});
