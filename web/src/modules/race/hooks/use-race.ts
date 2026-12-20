import { createContext, use } from "react";
import { useStore } from "#modules/common/hooks/use-store.ts";
import type { RaceController, RaceState } from "#modules/race/api/race-controller.ts";

export const RaceContext = createContext<RaceController | null>(null);

/** The page's race, which `AppProviders` provides. */
export function useRace(): RaceController {
  const race = use(RaceContext);
  if (!race) throw new Error("useRace outside AppProviders");
  return race;
}

/** A piece of the race's state, read again when it changes. */
export function useRaceState<S>(select: (state: RaceState) => S): S {
  return useStore(useRace(), select);
}
