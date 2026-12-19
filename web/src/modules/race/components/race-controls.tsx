import { useEffect, useRef } from "react";
import { finishSound, unlockAudio, yellowSound } from "#modules/race/helpers/beep.ts";
import { useRace, useRaceState } from "#modules/race/hooks/use-race.ts";

/** Yellow flag and restart (also on the space bar), stop, and a new race once it is over; the flags' sounds. */
export function RaceControls() {
  const race = useRace();
  const phase = useRaceState((state) => state.phase);
  const previous = useRef(phase);

  useEffect(() => {
    if (phase === previous.current) return;
    previous.current = phase;
    if (phase === "yellow") yellowSound();
    if (phase === "finished") finishSound();
  }, [phase]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // A focused button or field takes its own space.
      if (event.code !== "Space" || (event.target as HTMLElement | null)?.closest("button, input, select, textarea")) {
        return;
      }
      event.preventDefault();
      unlockAudio();
      if (race.state.phase === "yellow") race.resume();
      else race.yellowFlag();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [race]);

  if (phase === "finished") {
    return (
      <div className="race-controls">
        <button type="button" className="primary" onClick={() => race.reset()}>
          Nouvelle course
        </button>
      </div>
    );
  }

  return (
    <div className="race-controls">
      {phase === "yellow" ? (
        <button type="button" className="go big" onClick={() => race.resume()}>
          Reprendre (espace)
        </button>
      ) : (
        <button type="button" className="yellow big" onClick={() => race.yellowFlag()}>
          Drapeau jaune (espace)
        </button>
      )}
      <button type="button" className="danger" onClick={() => race.stop()}>
        Arrêter la course
      </button>
    </div>
  );
}
