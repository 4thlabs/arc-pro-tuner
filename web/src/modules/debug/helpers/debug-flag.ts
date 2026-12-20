const DEBUG_KEY = "arc-tuner/debug/v1";

/**
 * Whether the page runs in debug mode. `?debug` in the address turns it on and `?debug=0` off; the choice is kept, so
 * that it stays on from one visit to the next.
 */
export function debugFlag(storage: Storage, search: string): boolean {
  const value = new URLSearchParams(search).get("debug");
  if (value !== null) {
    if (value === "0" || value === "false") storage.removeItem(DEBUG_KEY);
    else storage.setItem(DEBUG_KEY, "1");
  }
  return storage.getItem(DEBUG_KEY) === "1";
}
