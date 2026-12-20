import { useTrack } from "#modules/track/hooks/use-track.ts";

export function ClearLapsButton() {
  const track = useTrack();

  return (
    <button type="button" title="Clear the lap times of the 6 cars" onClick={() => track.clearLaps()}>
      Clear laps
    </button>
  );
}
