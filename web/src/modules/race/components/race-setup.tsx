import { type CSSProperties, useEffect, useRef } from "react";
import { CAR_COUNT } from "#libs/powerbase";
import { carColor } from "#modules/common/helpers/car-colors.ts";
import { useDraft } from "#modules/common/hooks/use-draft.ts";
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
  const config = useRaceState((state) => state.setup);
  const saving = useRaceState((state) => state.saving);
  const anyPresent = present.some(Boolean);

  // Nobody picked yet: the cars whose controller is plugged in. Once: the page renders again while it is written.
  const picked = useRef(false);
  useEffect(() => {
    if (picked.current || config.cars.some(Boolean) || !anyPresent) return;
    picked.current = true;
    void race.pickPresentCars(present);
  }, [config.cars, anyPresent, present, race]);

  const mode = (value: RaceMode, label: string) => (
    <button
      type="button"
      className={config.mode === value ? "on" : undefined}
      aria-pressed={config.mode === value}
      onClick={() => void race.setConfig({ mode: value })}
    >
      {label}
    </button>
  );

  const length = config.mode === "laps" ? "laps" : "minutes";
  // What is typed, shown until written; emptied, until the field is left.
  const typed = useDraft(String(config[length]));

  return (
    <section className="race-setup">
      <div className="race-hero">
        <StartGantry lit={0} />
        <h2>New race</h2>
      </div>

      <div className="race-format">
        <div className="segmented">
          {mode("laps", "Laps")}
          {mode("time", "Time")}
        </div>
        <label className="race-length">
          <input
            type="number"
            min={RACE_LIMITS[length].min}
            max={RACE_LIMITS[length].max}
            value={typed.shown}
            onChange={(event) => {
              const value = event.target.value;
              // Emptied to type another number: nothing to write yet.
              typed.edit(value, value === "" ? undefined : race.setConfig({ [length]: Number(value) }));
            }}
            onBlur={typed.done}
          />
          {config.mode === "laps" ? "laps" : "minutes"}
        </label>
      </div>

      <h3>Starting grid</h3>

      <div className="race-cars">
        {CAR_IDS.map((carId) => {
          const color = carColor(carId);
          return (
            <label key={carId} className="race-car" style={{ "--car": color.css } as CSSProperties}>
              <input
                type="checkbox"
                checked={config.cars[carId - 1] ?? false}
                onChange={(event) => void race.setRacing(carId, event.target.checked)}
              />
              <span className="name">
                Car {carId}
                <small>{color.name}</small>
              </span>
              <span className={present[carId - 1] ? "plug on" : "plug"}>
                {present[carId - 1] ? "controller plugged in" : "no controller"}
              </span>
            </label>
          );
        })}
      </div>

      <div className="start-row">
        <button
          type="button"
          className="primary start"
          disabled={!connected || saving || !config.cars.some(Boolean)}
          title={connected ? undefined : "Connect the powerbase first"}
          onClick={() => {
            unlockAudio();
            race.start();
          }}
        >
          Start
        </button>
        <LightsTest />
      </div>
      {!connected && <p className="hint-line">Connect the powerbase to start the race.</p>}
    </section>
  );
}
