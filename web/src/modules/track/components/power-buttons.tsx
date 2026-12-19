import { useTrack, useTrackState } from "#modules/track/hooks/use-track.ts";

/** Track power on and off. */
export function PowerButtons() {
  const track = useTrack();
  const connected = useTrackState((state) => state.status === "connected");
  const lock = useTrackState((state) => state.powerLock);

  return (
    <>
      <button
        type="button"
        className="go"
        disabled={!connected || lock !== null}
        title={lock ?? "Allume la piste avec les puissances réglées"}
        onClick={() => void track.setPower(true)}
      >
        Courant ON
      </button>
      <button
        type="button"
        className="danger"
        disabled={!connected}
        title="Coupe le courant de la piste"
        onClick={() => void track.setPower(false)}
      >
        Courant OFF
      </button>
    </>
  );
}
