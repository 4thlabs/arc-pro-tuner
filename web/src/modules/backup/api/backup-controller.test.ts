import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, describe, expect, it } from "vitest";
import { emptySnapshot, type Persistence, PersonalStorage } from "#libs/storage";
import { BackupController } from "#modules/backup/api/backup-controller.ts";
import { parseExport } from "#modules/backup/helpers/export-file.ts";
import { EventLog } from "#modules/common/api/event-log.ts";
import { TuningStore } from "#modules/tuning/api/tuning-store.ts";
import { presetProfile } from "#modules/tuning/helpers/car-settings.ts";

const opened: PersonalStorage[] = [];
afterEach(() => {
  localStorage.clear();
  for (const storage of opened.splice(0)) storage.close();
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
  opened.push(storage);
  return storage;
}

function createBackup({ storage = openStorage(), persistence = persisted } = {}) {
  const tuning = new TuningStore(localStorage);
  const log = new EventLog();
  const backup = new BackupController(tuning, storage, log, { persistence, appVersion: "test" });
  return { tuning, log, storage, backup };
}

describe("BackupController", () => {
  it("still exports and imports the profiles when the storage cannot be opened", async () => {
    const { tuning, log, backup } = createBackup({ storage: openStorage(true) });
    await backup.start();
    tuning.savePreset(1, "Dry");

    const exported = parseExport(await (await backup.createExport()).text());
    expect(Object.keys(exported.presets)).toEqual(["Dry"]);
    expect(exported.records).toBeNull();

    await backup.importData({ presets: { Rain: presetProfile("soft") }, cars: null, records: emptySnapshot() }, "merge");
    expect(Object.keys(tuning.state.presets).sort()).toEqual(["Dry", "Rain"]);
    expect(log.state[0]).toMatchObject({ level: "error", message: expect.stringMatching(/records not written/) });
    expect(backup.state.loaded).toBe(false);
  });

  it("leaves the records alone when replacing from a file that has none", async () => {
    const { storage, backup } = createBackup();
    await storage.restore({ ...emptySnapshot(), trackPieces: [{ ref: "C8205", count: 8 }] }, "replace");
    await backup.start();

    await backup.importData({ presets: {}, cars: null, records: null }, "replace");

    expect((await storage.snapshot()).trackPieces).toEqual([{ ref: "C8205", count: 8 }]);
    expect(backup.state.hasData).toBe(true);
  });

  it("keeps an export made while the storage was still being read", async () => {
    let answer = (_state: "persisted") => {};
    const slow: Persistence = {
      state: () => new Promise((resolve) => (answer = resolve)),
      request: async () => "persisted",
    };
    const { backup } = createBackup({ persistence: slow });
    const started = backup.start();
    const date = new Date("2026-12-20T16:00:00.000Z");

    const exported = backup.exported(date);
    answer("persisted");
    await Promise.all([started, exported]);

    expect(backup.state).toMatchObject({ loaded: true, lastExportAt: date });
  });

  it("logs, as an error, profiles it could not write", async () => {
    const tuning = new TuningStore(new FullStorage());
    const log = new EventLog();
    const backup = new BackupController(tuning, openStorage(), log, { persistence: persisted, appVersion: "test" });
    await backup.start();

    await backup.importData({ presets: { Rain: presetProfile("soft") }, cars: null, records: null }, "merge");

    expect(log.state[0]).toMatchObject({
      level: "error",
      message: expect.stringMatching(/profiles and cars not written/),
    });
  });
});

/** A browser storage that is full: it reads nothing and refuses every write. */
class FullStorage implements Storage {
  readonly length = 0;
  clear() {}
  getItem() {
    return null;
  }
  key() {
    return null;
  }
  removeItem() {}
  setItem(): never {
    throw new DOMException("the storage is full", "QuotaExceededError");
  }
}
