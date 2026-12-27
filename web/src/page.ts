import type { RouterHistory } from "@tanstack/react-router";
import { Powerbase } from "#libs/powerbase";
import { EventLog } from "#modules/common/api/event-log.ts";
import { TraceRecorder } from "#modules/debug/api/trace-recorder.ts";
import { debugFlag } from "#modules/debug/helpers/debug-flag.ts";
import { RaceController } from "#modules/race/api/race-controller.ts";
import { ScreenWakeLock } from "#modules/screen/api/screen-wake-lock.ts";
import { TrackController } from "#modules/track/api/track-controller.ts";
import { TuningStore } from "#modules/tuning/api/tuning-store.ts";
import { createPageRouter } from "#router.ts";

/**
 * How long the yellow flag must have been up before a double tap restarts the race. Two controllers tapping in the same
 * notification, or a bit that flickers over a few, would else raise the flag and restart the race at once: the power
 * would come back. A tap that cuts the power is never held back.
 */
const RESTART_AFTER_YELLOW_MS = 2000;

type PageOptions = {
  /** The history the router reads and writes, the browser's unless given. */
  history?: RouterHistory;
  /** Where the settings are kept, the browser's localStorage unless given. */
  storage?: Storage;
  /** The connection to the powerbase, a real one unless given. */
  powerbase?: Powerbase;
};

/**
 * Creates, once, what the page is built on. The Bluetooth connection lives here, above the router: moving from one page
 * to another keeps it.
 */
export function createPage({ history, storage = localStorage, powerbase = new Powerbase() }: PageOptions = {}) {
  const log = new EventLog();
  const track = new TrackController(powerbase, log);
  const tuning = new TuningStore(storage);
  const race = new RaceController(track, log, storage);
  // The screen stays on while the powerbase is connected.
  const screen = new ScreenWakeLock(track, log);
  // Debug mode (`?debug`): the Bluetooth trace goes to the debug server, which keeps it if started with ARC_TRACE_FILE.
  const trace = new TraceRecorder(powerbase, log, race);
  if (debugFlag(storage, globalThis.location?.search ?? "")) trace.start();

  // The profiles another tab saved or removed.
  globalThis.addEventListener?.("storage", (event: StorageEvent) => {
    if (event.storageArea === storage) tuning.storageChanged(event.key);
  });

  // The Command carries the power, the brake and the pace speed of the settings: sent again when they change.
  track.setCars(tuning.drives());
  tuning.subscribe(() => track.setCars(tuning.drives()));
  const router = createPageRouter(history);

  // When the yellow flag went up, whoever raised it: a double tap restarts the race only once it is old enough.
  let yellowSince = 0;
  let phase = race.state.phase;
  race.subscribe(() => {
    if (race.state.phase === "yellow" && phase !== "yellow") yellowSince = Date.now();
    phase = race.state.phase;
  });

  // A double tap on the lane change button of a controller whose settings allow it raises the yellow flag, or restarts
  // the race during one, as the space bar does: the only button left free on the controllers. Best on a marshal's: a
  // driver who taps twice to change lanes would raise it. The restart only while the race page is the open route: the
  // lights and their beeps are only there, and the power must not come back unannounced. The tab may be in the
  // background: the countdown's beeps still sound there, and the drivers hear the restart coming. The flag cuts the
  // power: it works on any page.
  track.onLaneDoubleTap((carId) => {
    if (!tuning.state.cars[carId - 1]?.yellowFlag) return;
    const racePageShown = router.state.matches.some((match) => match.routeId === "/_app/race");
    if (race.state.phase === "yellow" && !racePageShown) {
      log.add(`Restart refused (car ${carId}): the race page is not shown`, "error");
      return;
    }
    if (race.state.phase === "yellow" && Date.now() - yellowSince < RESTART_AFTER_YELLOW_MS) {
      log.add(`Restart refused (car ${carId}): the yellow flag is less than 2 s old`, "error");
      return;
    }
    race.flagOrRestart(`car ${carId}`);
  });
  return { log, track, tuning, race, trace, screen, router };
}
