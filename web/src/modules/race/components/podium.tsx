import type { CSSProperties } from "react";
import { carColor } from "#modules/common/helpers/car-colors.ts";
import { formatLap } from "#modules/common/helpers/format-lap.ts";
import type { Standing } from "#modules/race/helpers/standings.ts";

/** The first three on steps, the winner in the middle. */
export function Podium({ rows }: { rows: readonly Standing[] }) {
  const steps = [rows[1], rows[0], rows[2]];
  return (
    <div className="podium">
      {steps.map((row, i) => {
        if (!row) return <div key={i} className="step empty" />;
        const color = carColor(row.carId);
        const place = rows.indexOf(row) + 1;
        return (
          <div key={row.carId} className={`step p${place}`} style={{ "--car": color.css } as CSSProperties}>
            <span className="who">
              Voiture {row.carId} · {color.name}
            </span>
            <span className="best">meilleur tour {formatLap(row.bestLap)}</span>
            <div className="block">{place}</div>
          </div>
        );
      })}
    </div>
  );
}
