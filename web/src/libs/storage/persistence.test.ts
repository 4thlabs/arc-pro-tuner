import { describe, expect, it } from "vitest";
import { browserPersistence } from "./persistence.ts";

/** A `navigator.storage` that grants persistence when asked, if `grants`. */
function fakeManager(grants: boolean) {
  let persisted = false;
  const manager = {
    persisted: async () => persisted,
    persist: async () => {
      persisted = grants;
      return persisted;
    },
  };
  return manager as unknown as StorageManager; // the two methods it is called with
}

describe("browserPersistence", () => {
  it("is best-effort until the browser grants persistence", async () => {
    const persistence = browserPersistence(fakeManager(true));

    expect(await persistence.state()).toBe("best-effort");
    expect(await persistence.request()).toBe("persisted");
    expect(await persistence.state()).toBe("persisted");
  });

  it("stays best-effort when the browser refuses", async () => {
    expect(await browserPersistence(fakeManager(false)).request()).toBe("best-effort");
  });

  it("is unsupported without the Storage API, or when it throws", async () => {
    const throwing = {
      persisted: () => Promise.reject(new Error("insecure")),
      persist: () => Promise.reject(new Error("insecure")),
    } as unknown as StorageManager; // the two methods it is called with

    expect(await browserPersistence(undefined).state()).toBe("unsupported");
    expect(await browserPersistence({} as StorageManager).request()).toBe("unsupported"); // no method at all
    expect(await browserPersistence(throwing).state()).toBe("unsupported");
  });
});
