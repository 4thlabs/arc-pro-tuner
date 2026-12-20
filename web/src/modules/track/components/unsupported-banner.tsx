import { useTrackState } from "#modules/track/hooks/use-track.ts";

/** Shown when this browser has no Web Bluetooth. */
export function UnsupportedBanner() {
  const unsupported = useTrackState((state) => state.status === "unsupported");
  if (!unsupported) return null;

  return (
    <div className="unsupported">
      Web Bluetooth n'est pas disponible ici. Ouvre la page dans <b>Chrome</b> ou <b>Edge</b> (Android, Windows, macOS,
      ChromeOS), servie en <b>https://</b> ou depuis <b>localhost</b>. Sur iPhone/iPad, utilise le navigateur{" "}
      <b>Bluefy</b>.
    </div>
  );
}
