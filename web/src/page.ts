import type { RouterHistory } from "@tanstack/react-router";
import { APP_VERSION } from "#app-version.ts";
import { Powerbase } from "#libs/powerbase";
import { type Persistence, PersonalStorage } from "#libs/storage";
import { BackupController } from "#modules/backup/api/backup-controller.ts";
import { EventLog } from "#modules/common/api/event-log.ts";
import { TraceRecorder } from "#modules/debug/api/trace-recorder.ts";
import { debugFlag } from "#modules/debug/helpers/debug-flag.ts";
import { RACE_SETTING, RaceController } from "#modules/race/api/race-controller.ts";
import { ScreenWakeLock } from "#modules/screen/api/screen-wake-lock.ts";
import { TrackController } from "#modules/track/api/track-controller.ts";
import { CARS_SETTING, type TuningData, TuningStore } from "#modules/tuning/api/tuning-store.ts";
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
  /** The browser's persistent storage, `navigator.storage` unless given. */
  persistence?: Persistence;
};

/**
 * Creates, once, what the page is built on. The Bluetooth connection lives here, above the router: moving from one page
 * to another keeps it. The profiles and settings are read first (a few ms), so that the page starts with them.
 */
export async function createPage({
  history,
  storage = localStorage,
  powerbase = new Powerbase(),
  personalStorage = new PersonalStorage(),
  persistence,
}: PageOptions = {}) {
  const log = new EventLog();
  const track = new TrackController(powerbase, log);
  const kept = await readSettings(personalStorage, log);
  const tuning = new TuningStore(kept.tuning, personalStorage, log);
  const race = new RaceController(track, log, {
    config: kept.race,
    save: (config) =>
      personalStorage
        .putSetting(RACE_SETTING, config)
        .catch((error: unknown) => log.add(`Race settings not saved: ${messageOf(error)}`, "error")),
  });
  const backup = new BackupController(tuning, personalStorage, log, {
    appVersion: APP_VERSION,
    ...(persistence && { persistence }),
    // An import wrote the profiles and settings: the page takes them.
    imported: async () => {
      await tuning.reload();
      race.reloadConfig(await personalStorage.setting(RACE_SETTING));
    },
  });
  void backup.start();
  // The screen stays on while the powerbase is connected.
  const screen = new ScreenWakeLock(track, log);
  // Debug mode (`?debug`): the Bluetooth trace goes to the debug server, which keeps it if started with ARC_TRACE_FILE.
  const trace = new TraceRecorder(powerbase, log, race);
  if (debugFlag(storage, globalThis.location?.search ?? "")) trace.start();

  // The Command carries the power, the brake and the pace speed of the settings: sent again when they change.
  track.setCars(tuning.drives());
  tuning.subscribe(() => track.setCars(tuning.drives()));
  // A saved profile or a tuned car is data to keep: the persistent storage follows it.
  tuning.subscribe(() => backup.tuningChanged());

  const router = createPageRouter(history);
  return { log, track, tuning, race, trace, screen, backup, router };
}

/** The profiles and settings kept; none if the storage cannot be read, which is logged: the page works without. */
async function readSettings(storage: PersonalStorage, log: EventLog): Promise<{ tuning: TuningData; race: unknown }> {
  try {
    const [profiles, cars, race] = await Promise.all([
      storage.profiles(),
      storage.setting(CARS_SETTING),
      storage.setting(RACE_SETTING),
    ]);
    return { tuning: { profiles, cars }, race };
  } catch (error) {
    log.add(`Storage unavailable, nothing will be kept in this browser: ${messageOf(error)}`, "error");
    return { tuning: { profiles: [], cars: undefined }, race: undefined };
  }
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
