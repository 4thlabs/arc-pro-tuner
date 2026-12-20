import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { EventLog } from "#modules/common/api/event-log.ts";
import { EventLogContext } from "#modules/common/hooks/use-event-log.ts";
import type { RaceController } from "#modules/race/api/race-controller.ts";
import { RaceContext } from "#modules/race/hooks/use-race.ts";
import type { TrackController } from "#modules/track/api/track-controller.ts";
import { TrackContext } from "#modules/track/hooks/use-track.ts";
import type { TuningStore } from "#modules/tuning/api/tuning-store.ts";
import { TuningContext } from "#modules/tuning/hooks/use-tuning.ts";

type AppProvidersProps = {
  children: ReactNode;
  queryClient: QueryClient;
  log: EventLog;
  track: TrackController;
  tuning: TuningStore;
  race: RaceController;
};

/** What every page reads beside the router: the query client, the journal, the track, the settings and the race. */
export function AppProviders({ children, queryClient, log, track, tuning, race }: AppProvidersProps) {
  return (
    <QueryClientProvider client={queryClient}>
      <EventLogContext value={log}>
        <TrackContext value={track}>
          <TuningContext value={tuning}>
            <RaceContext value={race}>{children}</RaceContext>
          </TuningContext>
        </TrackContext>
      </EventLogContext>
    </QueryClientProvider>
  );
}
