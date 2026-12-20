import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, describe, expect, it } from "vitest";
import { emptySnapshot, type Persistence, PersonalStorage, type ProfileRecord } from "#libs/storage";
import { BackupController } from "#modules/backup/api/backup-controller.ts";
import { type ExportData, parseExport } from "#modules/backup/helpers/export-file.ts";
import { EventLog } from "#modules/common/api/event-log.ts";
import { CARS_SETTING, TuningStore } from "#modules/tuning/api/tuning-store.ts";
import { sanitizeProfile } from "#modules/tuning/helpers/car-settings.ts";
import { PRESETS } from "#modules/tuning/helpers/presets.ts";

const closing: { close(): void }[] = [];
afterEach(() => {
  for (const opened of closing.splice(0)) opened.close();
});

const persisted: Persistence = { state: async () => "persisted", request: async () => "persisted" };

/** A storage on an IndexedDB of its own, or on one that cannot be opened (`broken`). */
function openStorage(broken = false) {
  const unavailable = {
    open: () => {
      throw new DOMException("storage blocked", "SecurityError");
    },
  } as unknown as IDBFactory; // the one method Dexie calls to open
  const storage = new PersonalStorage({ indexedDB: broken ? unavailable : new IDBFactory(), IDBKeyRange });
  closing.push(storage);
  return storage;
}

async function createBackup({ storage = openStorage(), persistence = persisted } = {}) {
  const log = new EventLog();
  // A storage that cannot be opened reads nothing, as the page then starts.
  const [profiles, cars] = await Promise.all([storage.profiles(), storage.setting(CARS_SETTING)]).catch(
    (): [ProfileRecord[], unknown] => [[], undefined],
  );
  const tuning = new TuningStore({ profiles, cars }, storage, log);
  closing.push(tuning);
  const backup = new BackupController(tuning, storage, log, {
    persistence,
    appVersion: "test",
    imported: () => tuning.reload(),
  });
  return { tuning, log, storage, backup };
}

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
    await backup.start();
    tuning.applyPreset(1, "soft");
    tuning.savePreset(2, "Rain");

    const exported = parseExport(await (await backup.createExport()).text());

    expect(Object.keys(exported.presets)).toEqual(["Rain"]);
    for (const builtIn of Object.values(PRESETS)) expect(exported.presets).not.toHaveProperty(builtIn.label);
    expect(exported.cars?.[0]?.preset).toBe("soft");
  });

  it("exports the race settings and the records the storage keeps", async () => {
    const { storage, backup } = await createBackup();
    await storage.putSetting("race", { mode: "time", minutes: 8 });
    await storage.restore({ trackPieces: [{ ref: "C8205", count: 8 }] }, "merge");
    await backup.start();

    const exported = parseExport(await (await backup.createExport()).text());

    expect(exported.race).toEqual({ mode: "time", minutes: 8 });
    expect(exported.records?.trackPieces).toEqual([{ ref: "C8205", count: 8 }]);
  });

  it("still exports the profiles and cars of the page when the storage cannot be opened", async () => {
    const { tuning, backup } = await createBackup({ storage: openStorage(true) });
    await backup.start();
    tuning.savePreset(1, "Dry");

    const exported = parseExport(await (await backup.createExport()).text());

    expect(Object.keys(exported.presets)).toEqual(["Dry"]);
    expect(exported.records).toBeNull();
  });

  it("changes nothing when an import cannot be written", async () => {
    const { tuning, log, backup } = await createBackup({ storage: openStorage(true) });
    await backup.start();

    await backup.importData(file({ presets: { Rain: profile } }), "merge");

    expect(tuning.state.presets).toEqual({});
    expect(log.state[0]).toMatchObject({ level: "error", message: expect.stringMatching(/^Import failed/) });
  });

  it("imports profiles, cars and records together, and the page takes them", async () => {
    const { tuning, storage, backup } = await createBackup();
    await backup.start();
    const car = { ...profile, power: 40, brake: 0, paceSpeed: 30, preset: "user:Rain" };
    const cars = Array.from({ length: 6 }, () => car);
    // A whole snapshot as records: its empty profiles must not replace the file's.
    const records = { ...emptySnapshot(), trackPieces: [{ ref: "C8205", count: 8 }] };

    await backup.importData(file({ presets: { Rain: profile }, cars, records }), "merge");

    expect(Object.keys(tuning.state.presets)).toEqual(["Rain"]);
    expect(tuning.state.cars[0]).toMatchObject({ power: 40, preset: "user:Rain" });
    expect(await storage.setting(CARS_SETTING)).toHaveLength(6);
    expect((await storage.snapshot()).trackPieces).toEqual([{ ref: "C8205", count: 8 }]);
  });

  it("leaves the records alone when replacing from a file that has none", async () => {
    const { storage, backup } = await createBackup();
    await storage.restore({ trackPieces: [{ ref: "C8205", count: 8 }] }, "replace");
    await backup.start();

    await backup.importData(file({}), "replace");

    expect((await storage.snapshot()).trackPieces).toEqual([{ ref: "C8205", count: 8 }]);
    expect(backup.state.hasData).toBe(true);
  });

  it("keeps an export made while the storage was still being read", async () => {
    let answer = (_state: "persisted") => {};
    const slow: Persistence = {
      state: () => new Promise((resolve) => (answer = resolve)),
      request: async () => "persisted",
    };
    const { backup } = await createBackup({ persistence: slow });
    const started = backup.start();
    const date = new Date("2026-12-20T16:00:00.000Z");

    const exported = backup.exported(date);
    answer("persisted");
    await Promise.all([started, exported]);

    expect(backup.state).toMatchObject({ persistence: "persisted", lastExportAt: date });
  });

  it("exports and imports while the browser still asks the user to keep the data", async () => {
    // Firefox asks the user, who may never answer.
    const asking: Persistence = { state: async () => "best-effort", request: () => new Promise(() => {}) };
    const { storage, tuning, backup } = await createBackup({ persistence: asking });
    await storage.putProfile({ name: "Dry", ...profile });
    await tuning.reload();

    await backup.start();
    const exported = parseExport(await (await backup.createExport()).text());
    await backup.importData(file({ presets: { Rain: profile } }), "merge");

    expect(Object.keys(exported.presets)).toEqual(["Dry"]);
    expect(Object.keys(tuning.state.presets).sort()).toEqual(["Dry", "Rain"]);
  });
});
