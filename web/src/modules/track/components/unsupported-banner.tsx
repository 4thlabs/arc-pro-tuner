import { useTrackState } from "#modules/track/hooks/use-track.ts";

/** Shown when this browser has no Web Bluetooth. */
export function UnsupportedBanner() {
  const unsupported = useTrackState((state) => state.status === "unsupported");
  if (!unsupported) return null;

  return (
    <div className="unsupported">
      Web Bluetooth is not available here. Open the page in <b>Chrome</b> or <b>Edge</b> (Android, Windows, macOS,
      ChromeOS), served over <b>https://</b> or from <b>localhost</b>. On iPhone/iPad, use the <b>Bluefy</b> browser.
    </div>
  );
}
