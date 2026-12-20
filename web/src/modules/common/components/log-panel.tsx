import { useEventLog } from "#modules/common/hooks/use-event-log.ts";
import { useStore } from "#modules/common/hooks/use-store.ts";

/** The journal: newest line first. */
export function LogPanel() {
  const log = useEventLog();
  const entries = useStore(log, (state) => state);

  return (
    <div className="log">
      {entries.map((entry) => (
        <div key={entry.id} className={entry.level}>
          {entry.time.toLocaleTimeString()} {entry.message}
        </div>
      ))}
    </div>
  );
}
