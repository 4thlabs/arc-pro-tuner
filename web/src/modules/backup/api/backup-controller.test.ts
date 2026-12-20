import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, describe, expect, it } from "vitest";
import { emptySnapshot, type Persistence, PersonalStorage } from "#libs/storage";
import { BackupController } from "#modules/backup/api/backup-controller.ts";
import { type ExportData, parseExport } from "#modules/backup/helpers/export-file.ts";
import { EventLog } from "#modules/common/api/event-log.ts";
import { RACE_SETTING } from "#modules/race/api/race-controller.ts";
import { CARS_SETTING, TuningStore } from "#modules/tuning/api/tuning-store.ts";
import { sanitizeProfile } from "#modules/tuning/helpers/car-settings.ts";
import { PRESETS } from "#modules/tuning/helpers/presets.ts";

const opened: PersonalStorage[] = [];
afterEach(() => {
  for (const storage of opened.splice(0)) storage.close();
});

const unsupported: Persistence = { state: async () => "unsupported", request: async () => "unsupported" };

/** A storage on an IndexedDB of its own, or on one that cannot be opened (`broken`). */
function openStorage(broken = false) {
  const unavailable = {
    open: () => {
      throw new DOMException("storage blocked", "SecurityError");
    },
  } as unknown as IDBFactory; // the one method Dexie calls to open
  const indexedDB = broken ? unavailable : new IDBFactory();
  const storage = new PersonalStorage({ indexedDB, IDBKeyRange, persistence: unsupported });
  opened.push(storage);
  return storage;
}

/** The backup as the page creates it, with the tuning read from the storage, and a count of the page's reloads. */
async function createBackup(storage = openStorage()) {
  const log = new EventLog();
  // A storage that cannot be opened reads nothing, as the page then starts.
  const [profiles, cars] = await Promise.all([storage.profiles(), storage.setting(CARS_SETTING)]).catch(() => [
    [],
    undefined,
  ]);
  const tuning = new TuningStore({ profiles: profiles ?? [], cars }, storage, log);
  const reloads = { count: 0 };
  const backup = new BackupController(tuning, storage, log, {
    appVersion: "test",
    reload: () => {
      reloads.count += 1;
    },
  });
  return { tuning, log, storage, backup, reloads };
}

const exportOf = async (backup: BackupController) => parseExport(await (await backup.createExport()).text());

const profile = sanitizeProfile({ max: 70 });
const file = (data: Partial<ExportData>): ExportData => ({
  presets: {},
  cars: null,
  race: undefined,
  records: null,
  ...data,
});

describe("BackupController", () => {
  it("exports the user's profiles only, never the built-in ones", async () => {
    const { tuning, backup } = await createBackup();
    tuning.applyPreset(1, "soft");
    tuning.savePreset(2, "Rain");

    const exported = await exportOf(backup);

    expect(Object.keys(exported.presets)).toEqual(["Rain"]);
    for (const builtIn of Object.values(PRESETS)) expect(exported.presets).not.toHaveProperty(builtIn.label);
    expect(exported.cars?.[0]?.preset).toBe("soft");
  });

  it("exports what the storage keeps: the race settings, the records, a profile another tab saved", async () => {
    const { storage, backup } = await createBackup();
    await storage.putSetting(RACE_SETTING, { mode: "time", minutes: 8 });
    await storage.restore({ trackPieces: [{ ref: "C8205", count: 8 }] }, "merge");
    await storage.putProfile({ ...profile, name: "Dry" });

    const exported = await exportOf(backup);

    expect(exported.race).toEqual({ mode: "time", minutes: 8 });
    expect(exported.records?.trackPieces).toEqual([{ ref: "C8205", count: 8 }]);
    expect(Object.keys(exported.presets)).toEqual(["Dry"]);
  });

  it("still exports the profiles and cars of the page when the storage cannot be opened", async () => {
    const { tuning, backup } = await createBackup(openStorage(true));
    tuning.savePreset(1, "Dry");
    tuning.setDrive(2, "power", 40);

    const exported = await exportOf(backup);

    expect(Object.keys(exported.presets)).toEqual(["Dry"]);
    expect(exported.cars?.[1]?.power).toBe(40);
    expect(exported.records).toBeNull();
  });

  it("keeps the date of an export", async () => {
    const { storage, backup } = await createBackup();
    const date = new Date("2026-12-20T16:00:00.000Z");

    await backup.exported(date);

    expect(await storage.lastExportAt()).toEqual(date);
  });

  it("imports profiles, cars and records together, then loads the page again", async () => {
    const { storage, log, backup, reloads } = await createBackup();
    const car = { ...profile, power: 40, brake: 0, paceSpeed: 30, preset: "user:Rain" };
    const cars = Array.from({ length: 6 }, () => car);
    // A whole snapshot as records: its empty profiles must not replace the file's.
    const records = { ...emptySnapshot(), trackPieces: [{ ref: "C8205", count: 8 }] };

    await backup.importData(file({ presets: { Rain: profile }, cars, race: { mode: "laps" }, records }), "merge");

    expect((await storage.profiles()).map(({ name }) => name)).toEqual(["Rain"]);
    expect(await storage.setting(CARS_SETTING)).toHaveLength(6);
    expect(await storage.setting(RACE_SETTING)).toEqual({ mode: "laps" });
    expect((await storage.snapshot()).trackPieces).toEqual([{ ref: "C8205", count: 8 }]);
    expect(log.state[0]?.message).toBe(
      "Import (merge): 1 profile(s), the settings of the 6 cars, the race settings, 1 record(s)",
    );
    expect(reloads.count).toBe(1);
  });

  it("changes nothing, and stays on the page, when an import cannot be written", async () => {
    const { log, backup, reloads } = await createBackup(openStorage(true));

    await backup.importData(file({ presets: { Rain: profile } }), "merge");

    expect(log.state[0]).toMatchObject({ level: "error", message: expect.stringMatching(/^Import failed/) });
    expect(reloads.count).toBe(0);
  });

  it("leaves the cars, the race settings and the records when the file has none, even replacing", async () => {
    const { storage, backup } = await createBackup();
    await storage.putSetting(CARS_SETTING, [{ power: 40 }]);
    await storage.putSetting(RACE_SETTING, { mode: "time" });
    await storage.restore({ trackPieces: [{ ref: "C8205", count: 8 }] }, "replace");

    await backup.importData(file({ presets: { Rain: profile } }), "replace");

    expect(await storage.setting(CARS_SETTING)).toEqual([{ power: 40 }]);
    expect(await storage.setting(RACE_SETTING)).toEqual({ mode: "time" });
    expect((await storage.snapshot()).trackPieces).toEqual([{ ref: "C8205", count: 8 }]);
  });
});
