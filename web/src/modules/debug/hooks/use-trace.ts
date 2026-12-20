import { createContext, use } from "react";
import { useStore } from "#modules/common/hooks/use-store.ts";
import type { TraceRecorder, TraceStatus } from "#modules/debug/api/trace-recorder.ts";

export const TraceContext = createContext<TraceRecorder | null>(null);

/** The page's trace, which `AppProviders` provides. */
export function useTrace(): TraceRecorder {
  const trace = use(TraceContext);
  if (!trace) throw new Error("useTrace outside AppProviders");
  return trace;
}

/** The trace's status, read again when it changes. */
export function useTraceStatus(): TraceStatus {
  return useStore(useTrace(), (state) => state.status);
}
