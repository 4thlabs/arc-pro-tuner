import type { CSSProperties } from "react";
import { type CarThrottle, TRIGGER_MAX } from "#libs/powerbase";
import { IconButton } from "#modules/common/components/icon-button.tsx";
import { LapSummary } from "#modules/common/components/lap-summary.tsx";
import { carColor } from "#modules/common/helpers/car-colors.ts";
import { CurveCanvas } from "#modules/tuning/components/curve-canvas.tsx";
import { PresetRow } from "#modules/tuning/components/preset-row.tsx";
import { percent, SliderRow } from "#modules/tuning/components/slider-row.tsx";
import { LIMITS } from "#modules/tuning/helpers/car-settings.ts";
import { useTuning, useTuningState } from "#modules/tuning/hooks/use-tuning.ts";

type CarCardProps = {
  carId: number;
  /** The car's controller, from the powerbase; null before the first notification. */
  live: CarThrottle | null;
  laps: readonly number[];
  connected: boolean;
  /** The car runs as a pace car. */
  pace: boolean;
  onPaceChange: (on: boolean) => void;
  onSendProfile: () => void;
};

/** One car: its controller live, its laps, its power, brake, pace car and throttle curve. */
export function CarCard({ carId, live, laps, connected, pace, onPaceChange, onSendProfile }: CarCardProps) {
  const tuning = useTuning();
  const car = useTuningState((state) => state.cars[carId - 1]);
  const color = carColor(carId);
  if (!car) return null;

  const present = live?.present ?? false;
  const controller =
    live && present
      ? `trigger ${live.trigger}/${TRIGGER_MAX}${live.brake ? " · BRAKE" : ""}${live.lane ? " · LANE" : ""}`
      : "no controller";

  return (
    <section className="card" style={{ "--car": color.css } as CSSProperties}>
      <div className="card-head">
        <h2>
          Car {carId} · {color.name}
        </h2>
        <span className="version">{live && present ? `controller v${live.controllerVersion}` : "—"}</span>
        <IconButton label="Send the profile to the powerbase" icon="send" disabled={!connected} onClick={onSendProfile} />
      </div>
      <div className="live">
        <i style={{ width: `${((present ? (live?.trigger ?? 0) : 0) / TRIGGER_MAX) * 100}%` }} />
      </div>
      <div className="flags">{pace ? `PACE CAR · ${controller}` : controller}</div>
      <LapSummary laps={laps} />

      <SliderRow
        label="Power"
        value={car.power}
        limits={LIMITS.power}
        format={percent}
        onChange={(value) => tuning.setDrive(carId, "power", value)}
      />
      <SliderRow
        label="Brake"
        value={car.brake}
        limits={LIMITS.brake}
        onChange={(value) => tuning.setDrive(carId, "brake", value)}
      />
      <SliderRow
        label={
          <button
            type="button"
            className={pace ? "pace on" : "pace"}
            disabled={!connected}
            aria-pressed={pace}
            title="The powerbase drives the car on its own, at the set speed"
            onClick={() => onPaceChange(!pace)}
          >
            Pace car
          </button>
        }
        title="Pace car speed"
        value={car.paceSpeed}
        limits={LIMITS.paceSpeed}
        format={percent}
        onChange={(value) => tuning.setDrive(carId, "paceSpeed", value)}
      />
      <label
        className="toggle"
        title="During a race, a double tap on this controller's lane change button raises the yellow flag, and during a yellow flag restarts the race (only while the race page is open, and once the flag is 2 s old). Best for a marshal's controller: a driver who taps twice to change lanes would raise it too."
      >
        <input
          type="checkbox"
          checked={car.yellowFlag}
          onChange={(event) => tuning.setYellowFlag(carId, event.target.checked)}
        />
        Yellow flag and restart on a lane change double tap
      </label>

      <CurveCanvas
        values={car.values}
        power={car.power}
        color={color.css}
        trigger={live && present ? live.trigger : null}
        onDraw={(values) => tuning.setValues(carId, values)}
      />

      <PresetRow carId={carId} />
      <SliderRow
        label="Dead zone"
        value={car.deadzone}
        limits={LIMITS.deadzone}
        onChange={(value) => tuning.setCurve(carId, "deadzone", value)}
      />
      <SliderRow
        label="Start"
        value={car.start}
        limits={LIMITS.start}
        format={percent}
        onChange={(value) => tuning.setCurve(carId, "start", value)}
      />
      <SliderRow
        label="Max"
        value={car.max}
        limits={LIMITS.max}
        format={percent}
        onChange={(value) => tuning.setCurve(carId, "max", value)}
      />
      <SliderRow
        label="Curve"
        title="< 1: sharp response early in the trigger · > 1: gentler start. You can also draw on the graph."
        value={car.curve}
        limits={LIMITS.curve}
        format={(value) => value.toFixed(2)}
        onChange={(value) => tuning.setCurve(carId, "curve", value)}
      />

    </section>
  );
}
