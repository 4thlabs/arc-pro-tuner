import { useTrack } from "#modules/track/hooks/use-track.ts";

export function ClearLapsButton() {
  const track = useTrack();

  return (
    <button type="button" title="Efface les temps au tour des 6 voitures" onClick={() => track.clearLaps()}>
      Chronos à zéro
    </button>
  );
}
