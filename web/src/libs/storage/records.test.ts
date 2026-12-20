import { describe, expect, it } from "vitest";
import { emptySnapshot, sanitizeSnapshot } from "./records.ts";

describe("sanitizeSnapshot", () => {
  it("is empty for anything but a snapshot", () => {
    for (const input of [null, 42, "x", [], { collection: "x" }]) {
      expect(sanitizeSnapshot(input)).toEqual(emptySnapshot());
    }
  });

  it("drops the records it cannot read, and keeps the others", () => {
    const snapshot = sanitizeSnapshot({
      collection: [
        { carId: "slotit-ca02m", status: "owned" },
        { carId: "", status: "owned" },
        { carId: "x", status: "stolen" },
        "car",
      ],
      trackPieces: [{ ref: "C8205", count: 7.6 }, { ref: "C8206", count: -1 }, { ref: "C8207" }],
      layouts: [{ id: "a", name: "Oval", pieces: [{ ref: "C8205", x: 10 }, { x: 0 }], seed: "42" }, { name: "no id" }],
    });

    expect(snapshot).toEqual({
      profiles: [],
      settings: [],
      collection: [{ carId: "slotit-ca02m", status: "owned", note: "", updatedAt: "" }],
      trackPieces: [{ ref: "C8205", count: 8 }],
      layouts: [
        {
          id: "a",
          name: "Oval",
          pieces: [{ ref: "C8205", x: 10, y: 0, rotation: 0, flipped: false }],
          seed: "42",
          updatedAt: "",
        },
      ],
    });
  });

  it("keeps the last record of a key, as the database would", () => {
    const snapshot = sanitizeSnapshot({
      trackPieces: [
        { ref: "C8205", count: 2 },
        { ref: "C8205", count: 5 },
      ],
    });

    expect(snapshot.trackPieces).toEqual([{ ref: "C8205", count: 5 }]);
  });

  it("keeps the profiles and settings by name and key, their fields unchecked", () => {
    const snapshot = sanitizeSnapshot({
      profiles: [{ name: " Rain ", max: 80 }, { name: "" }, { max: 1 }],
      settings: [{ key: "cars", value: [1, 2] }, { key: "race" }, { value: 1 }],
    });

    expect(snapshot.profiles).toEqual([{ name: "Rain", max: 80 }]);
    expect(snapshot.settings).toEqual([{ key: "cars", value: [1, 2] }]);
  });
});
