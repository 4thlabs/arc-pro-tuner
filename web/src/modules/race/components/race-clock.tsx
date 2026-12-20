import { useEffect, useState } from "react";
import { useRace, useRaceState } from "#modules/race/hooks/use-race.ts";

const TICK_MS = 100;

/** 83 400 ms as `1:23.4`. */
export function formatClock(ms: number): string {
  const tenths = Math.floor(Math.max(0, ms) / 100);
  const minutes = Math.floor(tenths / 600);
  const seconds = Math.floor((tenths % 600) / 10);
  return `${minutes}:${String(seconds).padStart(2, "0")}.${tenths % 10}`;
}

/** The race clock: the time raced, or the time left in a race against the clock. */
export function RaceClock() {
  const race = useRace();
  const config = useRaceState((state) => state.config);
  const [elapsed, setElapsed] = useState(() => race.elapsed());

  useEffect(() => {
    const id = setInterval(() => setElapsed(race.elapsed()), TICK_MS);
    return () => clearInterval(id);
  }, [race]);

  const left = config.mode === "time" ? config.minutes * 60_000 - elapsed : null;
  return (
    <div className="race-clock">
      <b>{formatClock(left ?? elapsed)}</b>
      <small>{left === null ? "temps de course" : "restant"}</small>
    </div>
  );
}
