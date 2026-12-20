import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildProfile, PROFILE_LENGTH } from "#libs/powerbase";
import { type Persistence, PersonalStorage } from "#libs/storage";
import { EventLog } from "#modules/common/api/event-log.ts";
import { CARS_SETTING, TuningStore } from "#modules/tuning/api/tuning-store.ts";

const closing: { close(): void }[] = [];
afterEach(() => {
  for (const opened of closing.splice(0)) opened.close();
});

const unsupported: Persistence = { state: async () => "unsupported", request: async () => "unsupported" };

/** A storage on an IndexedDB of its own, empty, unless it shares `indexedDB` with another (another tab). */
function openStorage(indexedDB = new IDBFactory()) {
  const storage = new PersonalStorage({ indexedDB, IDBKeyRange, persistence: unsupported });
  closing.push(storage);
  return storage;
}

/** A tuning store as the page creates it, once it shows what the storage keeps. */
async function loadTuning(storage: PersonalStorage, log = new EventLog()) {
  const tuning = new TuningStore(storage, log);
  closing.push(tuning);
  await tuning.ready;
  return tuning;
}

describe("TuningStore", () => {
  it("shows what the storage keeps", async () => {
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

    await tuning.setCurve(1, "max", 50);

    await vi.waitFor(() => expect(tuning.state.cars[0]?.preset).toBe("custom"));
    expect(tuning.state.cars[0]?.values).toEqual(buildProfile({ deadzone: 0, start: 0, max: 50, curve: 1 }));
  });

  it("keeps the curve of a deleted profile on the cars that used it, as custom", async () => {
    const storage = openStorage();
    const tuning = await loadTuning(storage);
    await tuning.setCurve(1, "curve", 2);
    await tuning.savePreset(1, "Evening");
    await tuning.applyPreset(2, "user:Evening");
    await vi.waitFor(() => expect(tuning.state.cars[1]).toMatchObject({ curve: 2, preset: "user:Evening" }));

    await tuning.deletePreset("Evening");

    await vi.waitFor(() => expect(tuning.state.presets).toEqual({}));
    expect(tuning.state.cars.map((car) => car.preset).slice(0, 2)).toEqual(["custom", "custom"]);
    expect(tuning.state.cars[1]?.curve).toBe(2);
    const kept = (await storage.setting(CARS_SETTING)) as { preset: string }[]; // the cars this store wrote
    expect(kept.slice(0, 2).map((car) => car.preset)).toEqual(["custom", "custom"]);
  });

  it("says when saving would replace another curve", async () => {
    const tuning = await loadTuning(openStorage());
    await tuning.savePreset(1, "A");
    await vi.waitFor(() => expect(tuning.state.presets.A).toBeDefined());

    expect(tuning.wouldReplace("A", 2)).toBe(false);
    await tuning.setCurve(2, "max", 40);
    await vi.waitFor(() => expect(tuning.wouldReplace("A", 2)).toBe(true));
  });

  it("shows what another tab or an import changes", async () => {
    const indexedDB = new IDBFactory();
    const tuning = await loadTuning(openStorage(indexedDB));
    const other = await loadTuning(openStorage(indexedDB));

    await other.savePreset(1, "Rain");
    await other.setDrive(2, "power", 40);
    await vi.waitFor(() => expect(Object.keys(tuning.state.presets)).toEqual(["Rain"]));
    await vi.waitFor(() => expect(tuning.state.cars[1]?.power).toBe(40));

    await openStorage(indexedDB).restore({ profiles: [{ name: "Wet" }] }, "replace");
    await vi.waitFor(() => expect(Object.keys(tuning.state.presets)).toEqual(["Wet"]));
    expect(tuning.state.cars[0]?.preset).toBe("custom");
  });

  it("changes what the storage keeps, not what it shows: another tab's change stays", async () => {
    const indexedDB = new IDBFactory();
    const storage = openStorage(indexedDB);
    const tuning = await loadTuning(storage);

    const other = await loadTuning(openStorage(indexedDB));

    // Another tab changes car 2, and this tab car 1, before either shows the other's change.
    await Promise.all([other.setDrive(2, "power", 40), tuning.setDrive(1, "power", 60)]);

    const kept = (await storage.setting(CARS_SETTING)) as { power: number }[]; // the cars both stores wrote
    expect(kept.slice(0, 2).map((car) => car.power)).toEqual([60, 40]);
  });

  it("shows nothing of a change it could not write, and logs the first error only", async () => {
    const storage = openStorage();
    const log = new EventLog();
    const tuning = await loadTuning(storage, log);
    storage.close();

    await tuning.setDrive(1, "power", 80);
    await tuning.setDrive(1, "power", 81);

    expect(log.state.filter((entry) => entry.level === "error")).toHaveLength(1);
    expect(tuning.state.cars[0]?.power).toBe(100);
  });

  it("says whether a profile was saved or removed, and logs each one it could not write", async () => {
    const storage = openStorage();
    const log = new EventLog();
    const tuning = await loadTuning(storage, log);
    expect(await tuning.savePreset(1, "Rain")).toBe(true);
    storage.close();

    expect(await tuning.setDrive(1, "power", 80)).toBe(false);
    expect(await tuning.savePreset(1, "Wet")).toBe(false);
    expect(await tuning.deletePreset("Rain")).toBe(false);

    expect(log.state.map((entry) => entry.message.split(":")[0])).toEqual([
      "Profile “Rain” not removed",
      "Profile “Wet” not saved",
      "Settings not saved in this browser",
    ]);
  });

  it("shows a change once written, before the storage tells its watchers", async () => {
    const tuning = await loadTuning(openStorage());

    void tuning.setDrive(1, "power", 40);
    void tuning.setValues(2, Array(PROFILE_LENGTH).fill(9));
    await tuning.settled();

    expect(tuning.state.cars[0]?.power).toBe(40);
    expect(tuning.state.cars[1]?.values[0]).toBe(9);
  });
});
