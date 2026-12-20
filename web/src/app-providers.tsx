import type { ReactNode } from "react";
import type { EventLog } from "#modules/common/api/event-log.ts";
import { EventLogContext } from "#modules/common/hooks/use-event-log.ts";
import type { TraceRecorder } from "#modules/debug/api/trace-recorder.ts";
import { TraceContext } from "#modules/debug/hooks/use-trace.ts";
import type { RaceController } from "#modules/race/api/race-controller.ts";
import { RaceContext } from "#modules/race/hooks/use-race.ts";
import type { ScreenWakeLock } from "#modules/screen/api/screen-wake-lock.ts";
import { ScreenWakeLockContext } from "#modules/screen/hooks/use-screen-wake-lock.ts";
import type { TrackController } from "#modules/track/api/track-controller.ts";
import { TrackContext } from "#modules/track/hooks/use-track.ts";
import type { TuningStore } from "#modules/tuning/api/tuning-store.ts";
import { TuningContext } from "#modules/tuning/hooks/use-tuning.ts";

type AppProvidersProps = {
  children: ReactNode;
  log: EventLog;
  track: TrackController;
  tuning: TuningStore;
  race: RaceController;
  trace: TraceRecorder;
  screen: ScreenWakeLock;
};

/** What every page reads beside the router: the journal, the track, the settings, the race, the trace and the screen's wake lock. */
export function AppProviders({ children, log, track, tuning, race, trace, screen }: AppProvidersProps) {
  return (
    <EventLogContext value={log}>
      <TrackContext value={track}>
        <TuningContext value={tuning}>
          <RaceContext value={race}>
            <TraceContext value={trace}>
              <ScreenWakeLockContext value={screen}>{children}</ScreenWakeLockContext>
            </TraceContext>
          </RaceContext>
        </TuningContext>
      </TrackContext>
    </EventLogContext>
  );
}
