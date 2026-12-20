import { useScreenKeptOn } from "#modules/screen/hooks/use-screen-wake-lock.ts";

/** A sun while the screen is kept on; nothing otherwise. */
export function ScreenOnBadge() {
  if (!useScreenKeptOn()) return null;
  return (
    <span
      className="screen-on"
      role="img"
      aria-label="Écran maintenu allumé"
      title="Écran maintenu allumé tant que la powerbase est connectée"
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <circle cx="12" cy="12" r="4.5" fill="currentColor" />
        <path
          d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}
