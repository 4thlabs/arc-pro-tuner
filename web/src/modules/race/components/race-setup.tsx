import { type CSSProperties, useEffect } from "react";
import { CAR_COUNT } from "#libs/powerbase";
import { carColor } from "#modules/common/helpers/car-colors.ts";
import { RACE_LIMITS, type RaceMode } from "#modules/race/api/race-controller.ts";
import { LightsTest } from "#modules/race/components/lights-test.tsx";
import { StartGantry } from "#modules/race/components/start-gantry.tsx";
import { unlockAudio } from "#modules/race/helpers/beep.ts";
import { useRace, useRaceState } from "#modules/race/hooks/use-race.ts";

type RaceSetupProps = {
  /** Car 1..6 has a controller plugged in. */
  present: readonly boolean[];
  connected: boolean;
};

const CAR_IDS = Array.from({ length: CAR_COUNT }, (_, i) => i + 1);

/** The kind of race, its length, the cars that take part, and the start. */
export function RaceSetup({ present, connected }: RaceSetupProps) {
  const race = useRace();
  const config = useRaceState((state) => state.config);
  const anyPresent = present.some(Boolean);

  // Nobody picked yet: the cars whose controller is plugged in.
  useEffect(() => {
    if (!config.cars.some(Boolean) && anyPresent) race.setConfig({ cars: present });
  }, [config.cars, anyPresent, present, race]);

  const mode = (value: RaceMode, label: string) => (
    <button
      type="button"
      className={config.mode === value ? "on" : undefined}
      aria-pressed={config.mode === value}
      onClick={() => race.setConfig({ mode: value })}
    >
      {label}
    </button>
  );

  const length = config.mode === "laps" ? "laps" : "minutes";

  return (
    <section className="race-setup">
      <div className="race-hero">
        <StartGantry lit={0} />
        <h2>Nouvelle course</h2>
      </div>

      <div className="race-format">
        <div className="segmented">
          {mode("laps", "Au tour")}
          {mode("time", "Au temps")}
        </div>
        <label className="race-length">
          <input
            type="number"
            min={RACE_LIMITS[length].min}
            max={RACE_LIMITS[length].max}
            value={config[length]}
            onChange={(event) => race.setConfig({ [length]: Number(event.target.value) })}
          />
          {config.mode === "laps" ? "tours" : "minutes"}
        </label>
      </div>

      <h3>Grille de départ</h3>

      <div className="race-cars">
        {CAR_IDS.map((carId) => {
          const color = carColor(carId);
          return (
            <label key={carId} className="race-car" style={{ "--car": color.css } as CSSProperties}>
              <input
                type="checkbox"
                checked={config.cars[carId - 1] ?? false}
                onChange={(event) =>
                  race.setConfig({ cars: config.cars.map((on, i) => (i === carId - 1 ? event.target.checked : on)) })
                }
              />
              <span className="name">
                Voiture {carId}
                <small>{color.name}</small>
              </span>
              <span className={present[carId - 1] ? "plug on" : "plug"}>
                {present[carId - 1] ? "manette branchée" : "pas de manette"}
              </span>
            </label>
          );
        })}
      </div>

      <div className="start-row">
        <button
          type="button"
          className="primary start"
          disabled={!connected || !config.cars.some(Boolean)}
          title={connected ? undefined : "Connecte d'abord la powerbase"}
          onClick={() => {
            unlockAudio();
            race.start();
          }}
        >
          Départ
        </button>
        <LightsTest />
      </div>
      {!connected && <p className="hint-line">Connecte la powerbase pour lancer la course.</p>}
    </section>
  );
}
