import { useTrack, useTrackState } from "#modules/track/hooks/use-track.ts";

/**
 * The track power, one button: it shows whether the power is on, and turns it the other way. The power is read from the
 * powerbase on connecting, then follows what the page sends.
 */
export function PowerToggle() {
  const track = useTrack();
  const connected = useTrackState((state) => state.status === "connected");
  const powered = useTrackState((state) => state.powered);
  const lock = useTrackState((state) => state.powerLock);

  // Locked off, as during the start lights and the yellow flags: nothing to turn.
  const locked = !powered && lock !== null;
  const title = !connected
    ? "Connecte la powerbase pour allumer la piste"
    : locked
      ? lock
      : powered
        ? "Courant allumé : cliquer pour le couper"
        : "Courant coupé : cliquer pour allumer la piste avec les puissances réglées";

  return (
    <button
      type="button"
      className={connected && powered ? "power go" : "power danger"}
      aria-pressed={connected && powered}
      disabled={!connected || locked}
      title={title}
      onClick={() => void track.setPower(!powered)}
    >
      {connected && powered ? "● Courant ON" : "○ Courant OFF"}
    </button>
  );
}
