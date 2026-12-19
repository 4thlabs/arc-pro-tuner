import { useTrack, useTrackState } from "#modules/track/hooks/use-track.ts";

const STATUS_LABEL = {
  unsupported: "Bluetooth indisponible",
  disconnected: "Déconnecté",
  connecting: "Connexion…",
  connected: "Connecté",
} as const;

/** Connect, disconnect, and the state of the link. */
export function ConnectionControls() {
  const track = useTrack();
  const status = useTrackState((state) => state.status);
  const deviceName = useTrackState((state) => state.deviceName);
  const connected = status === "connected";

  return (
    <>
      <button
        type="button"
        className="primary"
        disabled={status !== "disconnected"}
        onClick={() => void track.connect()}
      >
        Connecter
      </button>
      <button type="button" disabled={!connected} onClick={() => track.disconnect()}>
        Déconnecter
      </button>
      <div className="status">
        <div className={connected ? "status-dot on" : "status-dot"} />
        <span>{connected ? `Connecté : ${deviceName}` : STATUS_LABEL[status]}</span>
      </div>
    </>
  );
}
