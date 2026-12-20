import { createFileRoute } from "@tanstack/react-router";
import { CountdownOverlay } from "#modules/race/components/countdown-overlay.tsx";
import { Podium } from "#modules/race/components/podium.tsx";
import { RaceClock } from "#modules/race/components/race-clock.tsx";
import { RaceControls } from "#modules/race/components/race-controls.tsx";
import { RaceSetup } from "#modules/race/components/race-setup.tsx";
import { StandingsTable } from "#modules/race/components/standings-table.tsx";
import { standings } from "#modules/race/helpers/standings.ts";
import { useRace, useRaceState } from "#modules/race/hooks/use-race.ts";
import { useTrackState } from "#modules/track/hooks/use-track.ts";

export const Route = createFileRoute("/_app/course")({
  component: RacePage,
});

const BANNERS = {
  countdown: "Attention au départ…",
  racing: "Course",
  yellow: "Drapeau jaune",
  finishing: "Dernier tour",
  finished: "Course terminée",
} as const;

/** A race: its setup, then the lights, the clock, the standings and the flags. */
function RacePage() {
  const connected = useTrackState((state) => state.status === "connected");
  const live = useTrackState((state) => state.live);
  const controller = useRace();
  const race = useRaceState((state) => state);

  if (race.phase === "setup") {
    return (
      <main className="race">
        <RaceSetup present={live.map((car) => car?.present ?? false)} connected={connected} />
      </main>
    );
  }

  const rows = standings(race.cars, race.config.cars);
  const leaderLaps = rows[0]?.laps ?? 0;
  const lapInfo =
    race.config.mode === "laps" ? `Tour ${Math.min(leaderLaps + 1, race.config.laps)} / ${race.config.laps}` : null;

  return (
    <main className="race">
      <div className={`race-banner ${race.phase}`}>
        <span>{BANNERS[race.phase]}</span>
        {lapInfo && race.phase !== "finished" && <span>{lapInfo}</span>}
        <RaceClock />
      </div>
      {race.phase === "finished" && rows.length > 0 && <Podium rows={rows} />}
      <StandingsTable rows={rows} />
      <RaceControls />
      <CountdownOverlay lights={race.lights} greens={race.greens} onCancel={() => controller.stop()} />
    </main>
  );
}
