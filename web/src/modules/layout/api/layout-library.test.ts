import { beforeEach, describe, expect, it } from "vitest";
import { LayoutLibrary } from "#modules/layout/api/layout-library.ts";

beforeEach(() => localStorage.clear());

function storageWith(entries: Record<string, string> = {}): Storage {
  for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  return localStorage;
}

const PIECE = { ref: "C8205", x: 0, y: 0, heading: 0, turn: "right" as const };
const NOW = () => new Date("2026-12-21T10:00:00Z");

describe("LayoutLibrary", () => {
  it("starts with the powerbase owned, and keeps the counts set", () => {
    const storage = storageWith();
    const library = new LayoutLibrary(storage);
    expect(library.state.inventory).toEqual({ C8435: 1 });

    library.setCount("C8205", 6.7);
    library.setCount("C8206", -3);

    expect(new LayoutLibrary(storage).state.inventory).toEqual({ C8435: 1, C8205: 6, C8206: 0 });
  });

  it("keeps saved layouts, and replaces one saved under the same name", () => {
    const storage = storageWith();
    const library = new LayoutLibrary(storage, NOW);

    const first = library.save(" Oval ", [PIECE], 42);
    library.save("Figure", [PIECE, PIECE], null);
    const replaced = library.save("Oval", [PIECE, PIECE, PIECE], null);

    const layouts = new LayoutLibrary(storage).state.layouts;
    expect(replaced.id).toBe(first.id);
    expect(layouts.map((layout) => [layout.name, layout.pieces.length, layout.seed])).toEqual([
      ["Oval", 3, undefined],
      ["Figure", 2, undefined],
    ]);
    expect(first).toMatchObject({ name: "Oval", seed: 42, saved: "2026-12-21T10:00:00.000Z" });
  });

  it("removes a saved layout", () => {
    const storage = storageWith();
    const library = new LayoutLibrary(storage);
    const layout = library.save("Oval", [PIECE], null);

    library.remove(layout.id);

    expect(new LayoutLibrary(storage).state.layouts).toEqual([]);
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

    const { inventory, layouts } = new LayoutLibrary(storage).state;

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

    expect(new LayoutLibrary(storage).state).toEqual({ inventory: { C8435: 1 }, layouts: [] });
  });
});
