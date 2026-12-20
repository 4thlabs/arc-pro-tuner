import { useStore as useZustandStore } from "zustand";
import type { Store } from "#libs/store";

/**
 * A piece of a store's state, read again after each change. `select` must return a piece of the state as it is, not a
 * new object, or the component renders in a loop: to select several pieces, wrap it in Zustand's `useShallow`.
 */
export function useStore<T, S>(store: Store<T>, select: (state: T) => S): S {
  return useZustandStore(store.store, select);
}
