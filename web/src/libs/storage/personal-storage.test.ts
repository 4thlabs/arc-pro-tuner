import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, describe, expect, it } from "vitest";
import { PersonalStorage } from "./personal-storage.ts";
import { emptySnapshot, type StorageSnapshot } from "./records.ts";

const opened: PersonalStorage[] = [];
afterEach(() => {
  for (const storage of opened.splice(0)) storage.close();
});

/** A storage on an IndexedDB of its own, empty. */
function openStorage(indexedDB = new IDBFactory()) {
  const storage = new PersonalStorage({ indexedDB, IDBKeyRange });
  opened.push(storage);
  return storage;
}

const snapshot = (overrides: Partial<StorageSnapshot> = {}): StorageSnapshot => ({
  profiles: [],
  settings: [],
  collection: [{ carId: "scalextric-c4512", status: "owned", note: "", updatedAt: "2026-12-20T10:00:00.000Z" }],
  trackPieces: [{ ref: "C8205", count: 8 }],
  layouts: [
    { id: "l1", name: "Oval", pieces: [{ ref: "C8205", x: 0, y: 0, rotation: 0, flipped: false }], updatedAt: "" },
  ],
  ...overrides,
});

describe("PersonalStorage", () => {
  it("starts empty, with no export", async () => {
    const storage = openStorage();

    expect(await storage.snapshot()).toEqual(emptySnapshot());
    expect(await storage.recordCount()).toBe(0);
    expect(await storage.lastExportAt()).toBeNull();
  });

  it("keeps what it restored for the next visit", async () => {
    const indexedDB = new IDBFactory();
    const first = openStorage(indexedDB);
    expect(await first.restore(snapshot(), "replace")).toBe(3);
    first.close();

    const second = openStorage(indexedDB);
    expect(await second.snapshot()).toEqual(snapshot());
    expect(await second.recordCount()).toBe(3);
  });

  it("merges an import: the other records stay, the imported ones win on the same key", async () => {
    const storage = openStorage();
    const owned = [
      { ref: "C8205", count: 8 },
      { ref: "C8206", count: 4 },
    ];
    await storage.restore(snapshot({ trackPieces: owned }), "replace");

    const imported = snapshot({ collection: [], trackPieces: [{ ref: "C8205", count: 12 }], layouts: [] });
    await storage.restore(imported, "merge");

    const kept = await storage.snapshot();
    expect(kept.trackPieces).toEqual([
      { ref: "C8205", count: 12 },
      { ref: "C8206", count: 4 },
    ]);
    expect(kept.collection).toHaveLength(1);
    expect(kept.layouts).toHaveLength(1);
  });

  it("replaces every record on a replacing import", async () => {
    const storage = openStorage();
    await storage.restore(snapshot(), "replace");

    await storage.restore(snapshot({ collection: [], layouts: [] }), "replace");

    expect(await storage.snapshot()).toEqual(snapshot({ collection: [], layouts: [] }));
  });

  it("replaces the profiles on a replacing import, and only the settings the file has", async () => {
    const storage = openStorage();
    await storage.putSetting("cars", [1]);
    await storage.putSetting("race", { laps: 5 });

    await storage.restore(
      snapshot({ profiles: [{ name: "Rain", max: 80 }], settings: [{ key: "race", value: { laps: 9 } }] }),
      "replace",
    );

    expect(await storage.profiles()).toEqual([{ name: "Rain", max: 80 }]);
    expect(await storage.setting("cars")).toEqual([1]);
    expect(await storage.setting("race")).toEqual({ laps: 9 });
  });

  it("keeps a car the catalog may not know", async () => {
    const storage = openStorage();
    const unknown = { carId: "nsr-0000", status: "wanted" as const, note: "seen at a swap meet", updatedAt: "" };

    await storage.restore(snapshot({ collection: [unknown] }), "merge");

    expect((await storage.snapshot()).collection).toEqual([unknown]);
  });

  it("keeps the date of the last export", async () => {
    const storage = openStorage();
    const date = new Date("2026-12-20T16:00:00.000Z");

    await storage.setLastExportAt(date);

    expect(await storage.lastExportAt()).toEqual(date);
  });

  it("tells the profiles another tab changed", async () => {
    const indexedDB = new IDBFactory();
    const one = openStorage(indexedDB);
    const two = openStorage(indexedDB);
    const seen: string[][] = [];
    const stop = one.watchProfiles(
      (profiles) => seen.push(profiles.map((profile) => profile.name)),
      (error) => {
        throw error;
      },
    );
    await one.putProfile({ name: "Dry", max: 90 });
    await expect.poll(() => seen.at(-1)).toEqual(["Dry"]);

    await two.putProfile({ name: "Rain", max: 80 });

    await expect.poll(() => seen.at(-1)).toEqual(["Dry", "Rain"]);
    stop();
  });

  it("keeps the settings", async () => {
    const storage = openStorage();

    expect(await storage.setting("cars")).toBeUndefined();
    await storage.putSetting("cars", [{ power: 80 }]);
    expect(await storage.setting("cars")).toEqual([{ power: 80 }]);
  });

  it("leaves the tables a replacing import does not have", async () => {
    const storage = openStorage();
    await storage.restore(snapshot(), "replace");

    await storage.restore({ profiles: [{ name: "Rain", max: 80 }] }, "replace");

    expect(await storage.snapshot()).toEqual(snapshot({ profiles: [{ name: "Rain", max: 80 }] }));
  });
});
