import { createContext, use } from "react";
import { useStore } from "#modules/common/hooks/use-store.ts";
import type { TuningState, TuningStore } from "#modules/tuning/api/tuning-store.ts";

export const TuningContext = createContext<TuningStore | null>(null);

/** The page's tuning store, which `AppProviders` provides. */
export function useTuning(): TuningStore {
  const tuning = use(TuningContext);
  if (!tuning) throw new Error("useTuning outside AppProviders");
  return tuning;
}

/** A piece of the tuning state, read again when it changes. */
export function useTuningState<S>(select: (state: TuningState) => S): S {
  return useStore(useTuning(), select);
}
