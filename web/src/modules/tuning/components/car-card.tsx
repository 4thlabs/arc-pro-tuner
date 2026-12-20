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
      ? `gâchette ${live.trigger}/${TRIGGER_MAX}${live.brake ? " · FREIN" : ""}${live.lane ? " · VOIE" : ""}`
      : "manette absente";

  return (
    <section className="card" style={{ "--car": color.css } as CSSProperties}>
      <div className="card-head">
        <h2>
          Voiture {carId} · {color.name}
        </h2>
        <span className="version">{live && present ? `manette v${live.controllerVersion}` : "—"}</span>
        <IconButton label="Envoyer le profil à la powerbase" icon="send" disabled={!connected} onClick={onSendProfile} />
      </div>
      <div className="live">
        <i style={{ width: `${((present ? (live?.trigger ?? 0) : 0) / TRIGGER_MAX) * 100}%` }} />
      </div>
      <div className="flags">{pace ? `PACE CAR · ${controller}` : controller}</div>
      <LapSummary laps={laps} />

      <SliderRow
        label="Puissance"
        value={car.power}
        limits={LIMITS.power}
        format={percent}
        onChange={(value) => tuning.setDrive(carId, "power", value)}
      />
      <SliderRow
        label="Frein"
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
            title="La powerbase fait rouler la voiture seule, à la vitesse réglée"
            onClick={() => onPaceChange(!pace)}
          >
            Pace car
          </button>
        }
        title="Vitesse de la pace car"
        value={car.paceSpeed}
        limits={LIMITS.paceSpeed}
        format={percent}
        onChange={(value) => tuning.setDrive(carId, "paceSpeed", value)}
      />

      <CurveCanvas
        values={car.values}
        power={car.power}
        color={color.css}
        trigger={live && present ? live.trigger : null}
        onDraw={(values) => tuning.setValues(carId, values)}
      />

      <PresetRow carId={carId} />
      <SliderRow
        label="Zone morte"
        value={car.deadzone}
        limits={LIMITS.deadzone}
        onChange={(value) => tuning.setCurve(carId, "deadzone", value)}
      />
      <SliderRow
        label="Départ"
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
        label="Courbe"
        title="< 1 : réponse vive en début de gâchette · > 1 : début plus progressif. Tu peux aussi dessiner sur le graphe."
        value={car.curve}
        limits={LIMITS.curve}
        format={(value) => value.toFixed(2)}
        onChange={(value) => tuning.setCurve(carId, "curve", value)}
      />

    </section>
  );
}
