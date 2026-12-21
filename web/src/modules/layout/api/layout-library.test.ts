import { beforeEach, describe, expect, it } from "vitest";
import { EventLog } from "#modules/common/api/event-log.ts";
import { LayoutLibrary } from "#modules/layout/api/layout-library.ts";

beforeEach(() => localStorage.clear());

function libraryOn(storage: Storage, now?: () => Date, log = new EventLog()) {
  return new LayoutLibrary(storage, log, now);
}

/** The browser's storage, full: it refuses every write. */
function fullStorage(): Storage {
  return {
    get length() {
      return localStorage.length;
    },
    clear: () => localStorage.clear(),
    getItem: (key) => localStorage.getItem(key),
    key: (index) => localStorage.key(index),
    removeItem: (key) => localStorage.removeItem(key),
    setItem: () => {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    },
  };
}

function storageWith(entries: Record<string, string> = {}): Storage {
  for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  return localStorage;
}

const PIECE = { ref: "C8205", x: 0, y: 0, heading: 0, turn: "right" as const };
const NOW = () => new Date("2026-12-21T10:00:00Z");

describe("LayoutLibrary", () => {
  it("starts with the powerbase owned, and keeps the counts set", () => {
    const storage = storageWith();
    const library = libraryOn(storage);
    expect(library.state.inventory).toEqual({ C8435: 1 });

    library.setCount("C8205", 6.7);
    library.setCount("C8206", -3);

    expect(libraryOn(storage).state.inventory).toEqual({ C8435: 1, C8205: 6, C8206: 0 });
  });

  it("keeps saved layouts, and replaces one saved under the same name", () => {
    const storage = storageWith();
    const library = libraryOn(storage, NOW);

    const first = library.save(" Oval ", [PIECE], 42);
    library.save("Figure", [PIECE, PIECE], null);
    const replaced = library.save("Oval", [PIECE, PIECE, PIECE], null);

    const layouts = libraryOn(storage).state.layouts;
    expect(replaced?.id).toBe(first?.id);
    expect(layouts.map((layout) => [layout.name, layout.pieces.length, layout.seed])).toEqual([
      ["Oval", 3, undefined],
      ["Figure", 2, undefined],
    ]);
    expect(first).toMatchObject({ name: "Oval", seed: 42, saved: "2026-12-21T10:00:00.000Z" });
  });

  it("removes a saved layout", () => {
    const storage = storageWith();
    const library = libraryOn(storage);
    const layout = library.save("Oval", [PIECE], null);

    library.remove(layout?.id ?? "");

    expect(libraryOn(storage).state.layouts).toEqual([]);
  });

  it("reads back what storage holds, sanitized: unknown references kept, broken entries left out", () => {
    const storage = storageWith({
      "arc-tuner/track-pieces/v1": JSON.stringify({ C8205: 4, X9999: 2, C8206: "many", C8234: 1e9 }),
      "arc-tuner/layouts/v1": JSON.stringify([
        { id: "a", name: "Kept", seed: 7, saved: "2026-01-01T00:00:00.000Z", pieces: [{ ...PIECE, heading: 17 }, { ref: "X9999", x: 1, y: 2, heading: 3, turn: "left" }, { ref: "C8205" }] },
        { id: "b", name: "  ", pieces: [] },
        { id: "c", name: "No pieces" },
        "junk",
      ]),
    });

    const { inventory, layouts } = libraryOn(storage).state;

    expect(inventory).toEqual({ C8205: 4, X9999: 2, C8234: 999 });
    expect(layouts).toEqual([
      {
        id: "a",
        name: "Kept",
        seed: 7,
        saved: "2026-01-01T00:00:00.000Z",
        pieces: [
          { ...PIECE, heading: 1 },
          { ref: "X9999", x: 1, y: 2, heading: 3, turn: "left" },
        ],
      },
    ]);
  });

  it("starts afresh from storage that does not hold JSON", () => {
    const storage = storageWith({ "arc-tuner/track-pieces/v1": "{", "arc-tuner/layouts/v1": "nope" });

    expect(libraryOn(storage).state).toEqual({ inventory: { C8435: 1 }, layouts: [] });
  });

  it("changes nothing the storage refuses, and says so in the log", () => {
    libraryOn(storageWith()).save("Oval", [PIECE], null);
    const log = new EventLog();
    const library = libraryOn(fullStorage(), NOW, log);
    const before = library.state;

    expect(library.save("Figure", [PIECE], null)).toBeNull();
    expect(library.save("Oval", [PIECE, PIECE], null)).toBeNull();
    expect(library.remove(before.layouts[0]?.id ?? "")).toBe(false);
    library.setCount("C8205", 4);

    expect(library.state).toBe(before);
    expect(libraryOn(localStorage).state.layouts.map((layout) => layout.pieces.length)).toEqual([1]);
    expect(log.state.map((entry) => [entry.level, entry.message])).toEqual([
      ["error", "Pieces owned not saved: the browser's storage refused it (QuotaExceededError). Remove saved layouts to make room"],
      ["error", "Layout “Oval” not removed: the browser's storage refused it (QuotaExceededError). Remove saved layouts to make room"],
      ["error", "Layout “Oval” not saved: the browser's storage refused it (QuotaExceededError). Remove saved layouts to make room"],
      ["error", "Layout “Figure” not saved: the browser's storage refused it (QuotaExceededError). Remove saved layouts to make room"],
    ]);
  });
});
