import { createContext, use } from "react";
import { useStore } from "#modules/common/hooks/use-store.ts";
import type { TrackController, TrackSnapshot } from "#modules/track/api/track-controller.ts";

export const TrackContext = createContext<TrackController | null>(null);

/** The page's track controller, which `AppProviders` provides. */
export function useTrack(): TrackController {
  const track = use(TrackContext);
  if (!track) throw new Error("useTrack outside AppProviders");
  return track;
}

/** A piece of the track's state, read again when it changes. */
export function useTrackState<S>(select: (state: TrackSnapshot) => S): S {
  return useStore(useTrack(), select);
}
