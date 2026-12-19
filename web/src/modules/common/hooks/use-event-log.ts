import { createContext, use } from "react";
import type { EventLog } from "#modules/common/api/event-log.ts";

export const EventLogContext = createContext<EventLog | null>(null);

/** The page's journal, which `AppProviders` provides. */
export function useEventLog(): EventLog {
  const log = use(EventLogContext);
  if (!log) throw new Error("useEventLog outside AppProviders");
  return log;
}
