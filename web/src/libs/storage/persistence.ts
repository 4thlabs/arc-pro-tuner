/**
 * Whether the browser may clear the page's storage by itself: `persisted` it will not; `best-effort` it may, when the
 * device runs out of space or, on Safari, after 7 days without a visit; `unsupported` the browser cannot tell.
 */
export type PersistenceState = "persisted" | "best-effort" | "unsupported";

/** Reads and asks for persistent storage: `browserPersistence` in the page, a fake in the tests. */
export type Persistence = {
  /** The current state, asking nothing. */
  state(): Promise<PersistenceState>;
  /**
   * Asks the browser to keep the storage. Chrome and Edge decide from how the page is used (installed, bookmarked),
   * Firefox asks the user, Safari decides mostly from whether the page runs from the Home Screen.
   */
  request(): Promise<PersistenceState>;
};

/** The browser's persistence, through `navigator.storage`. */
export function browserPersistence(manager: StorageManager | undefined = globalThis.navigator?.storage): Persistence {
  // Some browsers have `navigator.storage` without these two, and they may throw outside a secure context.
  const ask = async (call: "persisted" | "persist"): Promise<PersistenceState> => {
    if (typeof manager?.persisted !== "function" || typeof manager.persist !== "function") return "unsupported";
    try {
      return (await manager[call]()) ? "persisted" : "best-effort";
    } catch {
      return "unsupported";
    }
  };
  return { state: () => ask("persisted"), request: () => ask("persist") };
}
