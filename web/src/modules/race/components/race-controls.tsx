import { useEffect, useRef } from "react";
import { finishSound, unlockAudio, yellowSound } from "#modules/race/helpers/beep.ts";
import { useRace, useRaceState } from "#modules/race/hooks/use-race.ts";

/**
 * Yellow flag and restart (also on the space bar, and on a double tap on a lane change button set for it, which does the
 * same), stop, and a new race once it is over; the flags' sounds.
 */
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
      const target = event.target instanceof Element ? event.target : null;
      if (event.code !== "Space" || target?.closest("button, input, select, textarea")) return;
      event.preventDefault();
      // A held key repeats: only its first press counts, or it would flip the flag many times a second.
      if (event.repeat) return;
      unlockAudio();
      race.flagOrRestart();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [race]);

  if (phase === "finished") {
    return (
      <div className="race-controls">
        <button type="button" className="primary" onClick={() => race.reset()}>
          New race
        </button>
      </div>
    );
  }

  return (
    <div className="race-controls">
      {phase === "yellow" ? (
        <button
          type="button"
          className="go big"
          title="Also a double tap on the lane change button of a controller set for it in its car's settings"
          onClick={() => race.resume()}
        >
          Resume (space)
        </button>
      ) : (
        <button
          type="button"
          className="yellow big"
          title="Also a double tap on the lane change button of a controller set for it in its car's settings"
          onClick={() => race.yellowFlag()}
        >
          Yellow flag (space)
        </button>
      )}
      <button type="button" className="danger" onClick={() => race.stop()}>
        Stop the race
      </button>
    </div>
  );
}
