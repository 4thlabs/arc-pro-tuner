import { createContext, use } from "react";
import { useStore } from "#modules/common/hooks/use-store.ts";
import type { ScreenWakeLock } from "#modules/screen/api/screen-wake-lock.ts";

export const ScreenWakeLockContext = createContext<ScreenWakeLock | null>(null);

/** The page's screen wake lock, which `AppProviders` provides. */
export function useScreenWakeLock(): ScreenWakeLock {
  const wakeLock = use(ScreenWakeLockContext);
  if (!wakeLock) throw new Error("useScreenWakeLock outside AppProviders");
  return wakeLock;
}

/** Whether the screen is kept on, read again when it changes. */
export function useScreenKeptOn(): boolean {
  return useStore(useScreenWakeLock(), (state) => state.held);
}
