import type { RouterHistory } from "@tanstack/react-router";
import { APP_VERSION } from "#app-version.ts";
import { Powerbase } from "#libs/powerbase";
import { PersonalStorage } from "#libs/storage";
import { BackupController } from "#modules/backup/api/backup-controller.ts";
import { EventLog } from "#modules/common/api/event-log.ts";
import { TraceRecorder } from "#modules/debug/api/trace-recorder.ts";
import { debugFlag } from "#modules/debug/helpers/debug-flag.ts";
import { RACE_SETTING, RaceController, type RaceSettings } from "#modules/race/api/race-controller.ts";
import { ScreenWakeLock } from "#modules/screen/api/screen-wake-lock.ts";
import { TrackController } from "#modules/track/api/track-controller.ts";
import { TuningStore } from "#modules/tuning/api/tuning-store.ts";
import { createPageRouter } from "#router.ts";

type PageOptions = {
  /** The history the router reads and writes, the browser's unless given. */
  history?: RouterHistory;
  /** Where the debug flag is kept, the browser's localStorage unless given. */
  storage?: Storage;
  /** The connection to the powerbase, a real one unless given. */
  powerbase?: Powerbase;
  /** Where the profiles, the settings and the records are kept, the browser's IndexedDB unless given. */
  personalStorage?: PersonalStorage;
};

/**
 * Creates, once, what the page is built on. The Bluetooth connection lives here, above the router: moving from one page
 * to another keeps it. The personal storage is the only copy of the user's data: the areas show what it keeps, as it
 * changes, and write their changes to it. `ready` settles once they show it (a few ms).
 */
export function createPage({
  history,
  storage = localStorage,
  powerbase = new Powerbase(),
  personalStorage = new PersonalStorage(),
}: PageOptions = {}) {
  const log = new EventLog();
  const track = new TrackController(powerbase, log);
  const tuning = new TuningStore(personalStorage, log);
  const race = new RaceController(track, log, raceSettings(personalStorage));
  const backup = new BackupController(personalStorage, log, { appVersion: APP_VERSION });
  // The screen stays on while the powerbase is connected.
  const screen = new ScreenWakeLock(track, log);
  // Debug mode (`?debug`): the Bluetooth trace goes to the debug server, which keeps it if started with ARC_TRACE_FILE.
  const trace = new TraceRecorder(powerbase, log, race);
  if (debugFlag(storage, globalThis.location?.search ?? "")) trace.start();

  // The Command carries the power, the brake and the pace speed of the settings: sent again when they change, from
  // this page, an import or another tab. Each frame takes the last ones, never reading the storage.
  track.setCars(tuning.drives());
  tuning.subscribe(() => track.setCars(tuning.drives()));

  const ready = Promise.all([tuning.ready, race.ready]).then(() => {});
  const router = createPageRouter(history);
  return { log, track, tuning, race, trace, screen, backup, router, ready };
}

/** The race's settings, in the personal storage. */
const raceSettings = (storage: PersonalStorage): RaceSettings => ({
  watch: (listener, onError) => storage.watch(() => storage.setting(RACE_SETTING), listener, onError),
  update: async (change) => {
    let kept: unknown;
    await storage.update(async (writer) => {
      kept = change(await writer.setting(RACE_SETTING));
      await writer.putSetting(RACE_SETTING, kept);
    });
    return kept;
  },
});
