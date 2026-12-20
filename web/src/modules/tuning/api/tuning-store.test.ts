import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, describe, expect, it } from "vitest";
import { buildProfile } from "#libs/powerbase";
import { PersonalStorage, type ProfileRecord } from "#libs/storage";
import { EventLog } from "#modules/common/api/event-log.ts";
import { CARS_SETTING, TuningStore, type TuningStorage } from "#modules/tuning/api/tuning-store.ts";

const closing: { close(): void }[] = [];
afterEach(() => {
  for (const opened of closing.splice(0)) opened.close();
});

/** A storage on an IndexedDB of its own, empty, unless it shares `indexedDB` with another (another tab). */
function openStorage(indexedDB = new IDBFactory()) {
  const storage = new PersonalStorage({ indexedDB, IDBKeyRange });
  closing.push(storage);
  return storage;
}

/** A tuning store as the page creates it: what the storage keeps, read first. */
async function loadTuning(storage: PersonalStorage, log = new EventLog()) {
  const [profiles, cars] = await Promise.all([storage.profiles(), storage.setting(CARS_SETTING)]);
  const tuning = new TuningStore({ profiles, cars }, storage, log);
  closing.push(tuning);
  return tuning;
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

  it("takes the profiles another tab saves or removes", async () => {
    const indexedDB = new IDBFactory();
    const one = await loadTuning(openStorage(indexedDB));
    const two = await loadTuning(openStorage(indexedDB));
    one.savePreset(1, "Rain");
    one.applyPreset(1, "user:Rain");

    await expect.poll(() => Object.keys(two.state.presets)).toEqual(["Rain"]);

    two.deletePreset("Rain");

    await expect.poll(() => Object.keys(one.state.presets)).toEqual([]);
    expect(one.state.cars[0]?.preset).toBe("custom");
  });

  it("writes none of its cars when it takes the profiles of another tab", async () => {
    const indexedDB = new IDBFactory();
    const storage = openStorage(indexedDB);
    const one = await loadTuning(storage);
    const two = await loadTuning(openStorage(indexedDB));
    one.setDrive(1, "power", 40);
    one.savePreset(2, "Rain");
    await expect.poll(() => Object.keys(two.state.presets)).toEqual(["Rain"]);
    await settle();

    expect((await loadTuning(storage)).state.cars[0]?.power).toBe(40);
  });

  it("reads the cars and profiles an import wrote", async () => {
    const storage = openStorage();
    const tuning = await loadTuning(storage);
    await storage.restore({ profiles: [{ name: "Wet", max: 70 }], settings: [] }, "replace");
    await storage.putSetting(CARS_SETTING, Array.from({ length: 6 }, () => ({ power: 33, preset: "user:Wet" })));

    await tuning.reload();

    expect(Object.keys(tuning.state.presets)).toEqual(["Wet"]);
    expect(tuning.state.cars[0]).toMatchObject({ power: 33, preset: "user:Wet" });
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

  it("has data once a profile is saved or a car tuned", async () => {
    expect((await loadTuning(openStorage())).hasData()).toBe(false);

    const tuned = await loadTuning(openStorage());
    tuned.setDrive(1, "power", 80);
    expect(tuned.hasData()).toBe(true);

    const saved = await loadTuning(openStorage());
    saved.savePreset(1, "Rain");
    expect(saved.hasData()).toBe(true);
  });

  it("keeps a profile it saved when profiles read before the save come in", async () => {
    const storage = openStorage();
    // The profiles come in when the test says, as a read made before the save would.
    let showProfiles = (_records: ProfileRecord[]) => {};
    const watched: TuningStorage = {
      profiles: () => storage.profiles(),
      setting: (key) => storage.setting(key),
      putProfile: (profile) => storage.putProfile(profile),
      deleteProfile: (name) => storage.deleteProfile(name),
      putSetting: (key, value) => storage.putSetting(key, value),
      watchProfiles: (listener) => {
        showProfiles = listener;
        return () => {};
      },
    };
    const tuning = new TuningStore({ profiles: [], cars: undefined }, watched, new EventLog());
    tuning.savePreset(1, "Wet");

    showProfiles([{ name: "Dry", max: 90 }]);

    expect(Object.keys(tuning.state.presets).sort()).toEqual(["Dry", "Wet"]);
    expect(tuning.state.cars[0]?.preset).toBe("user:Wet");

    // Once the storage shows the save, another tab's removal is taken.
    showProfiles(await storage.profiles());
    showProfiles([]);
    expect(tuning.state.presets).toEqual({});
    expect(tuning.state.cars[0]?.preset).toBe("custom");
  });

  it("takes another tab's change of a profile it saved, once its own save is written", async () => {
    const storage = openStorage();
    let showProfiles = (_records: ProfileRecord[]) => {};
    const watched: TuningStorage = {
      profiles: () => storage.profiles(),
      setting: (key) => storage.setting(key),
      putProfile: (profile) => storage.putProfile(profile),
      deleteProfile: (name) => storage.deleteProfile(name),
      putSetting: (key, value) => storage.putSetting(key, value),
      watchProfiles: (listener) => {
        showProfiles = listener;
        return () => {};
      },
    };
    const tuning = new TuningStore({ profiles: [], cars: undefined }, watched, new EventLog());
    tuning.savePreset(1, "Rain");
    await settle();

    // Another tab changed "Rain", then removed it, before this tab saw its own save.
    showProfiles([{ name: "Rain", max: 10 }]);
    expect(tuning.state.presets.Rain).toMatchObject({ max: 10 });
    showProfiles([]);
    expect(tuning.state.presets).toEqual({});
  });
});
