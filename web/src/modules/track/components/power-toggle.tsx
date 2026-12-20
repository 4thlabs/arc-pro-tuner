import { useTrack, useTrackState } from "#modules/track/hooks/use-track.ts";

/**
 * The track power, one button: it shows whether the power is on, and turns it the other way. The power is read from the
 * powerbase on connecting, then follows what the page sends. When the page cannot be sure the track is off, a click
 * always stops it.
 */
export function PowerToggle() {
  const track = useTrack();
  const connected = useTrackState((state) => state.status === "connected");
  const powered = useTrackState((state) => state.powered);
  const failed = useTrackState((state) => state.commandFailed);
  const lock = useTrackState((state) => state.powerLock);

  // The powerbase keeps the last Command that reached it: the page does not know the track while disconnected.
  if (!connected) {
    return (
      <button
        type="button"
        className="power"
        disabled
        title="Déconnecté : la powerbase garde la dernière commande reçue, la piste peut être sous courant"
      >
        Courant ?
      </button>
    );
  }

  // The last Command did not get through: the track may run as before. A click sends the power off.
  if (failed) {
    return (
      <button
        type="button"
        className="power danger"
        title="La dernière commande n'est pas passée : cliquer pour couper le courant"
        onClick={() => void track.setPower(false)}
      >
        ⚠ Courant ?
      </button>
    );
  }

  // Locked off, as during the start lights and the yellow flags: a click sends the power off again.
  const title =
    lock !== null && !powered
      ? `${lock} : cliquer pour renvoyer la coupure`
      : powered
        ? "Courant allumé : cliquer pour le couper"
        : "Courant coupé : cliquer pour allumer la piste avec les puissances réglées";

  return (
    <button
      type="button"
      className={powered ? "power go" : "power danger"}
      aria-pressed={powered}
      title={title}
      onClick={() => void track.setPower(!powered && lock === null)}
    >
      {powered ? "● Courant ON" : "○ Courant OFF"}
    </button>
  );
}
