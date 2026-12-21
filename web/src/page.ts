import type { RouterHistory } from "@tanstack/react-router";
import { Powerbase } from "#libs/powerbase";
import { EventLog } from "#modules/common/api/event-log.ts";
import { TraceRecorder } from "#modules/debug/api/trace-recorder.ts";
import { debugFlag } from "#modules/debug/helpers/debug-flag.ts";
import { LayoutEditor } from "#modules/layout/api/layout-editor.ts";
import { LayoutLibrary } from "#modules/layout/api/layout-library.ts";
import { RaceController } from "#modules/race/api/race-controller.ts";
import { ScreenWakeLock } from "#modules/screen/api/screen-wake-lock.ts";
import { TrackController } from "#modules/track/api/track-controller.ts";
import { TuningStore } from "#modules/tuning/api/tuning-store.ts";
import { createPageRouter } from "#router.ts";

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
  // The track pieces and the layouts: the layout being edited stays while moving between pages.
  const layouts = new LayoutLibrary(storage, log);
  const editor = new LayoutEditor(log);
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
  return { log, track, tuning, race, layouts, editor, trace, screen, router };
}
