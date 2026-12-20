import type { CSSProperties } from "react";
import { formatLap } from "#modules/common/helpers/format-lap.ts";
import { carColor } from "#modules/common/helpers/car-colors.ts";
import { TICKS_PER_SECOND } from "#libs/powerbase";
import type { Gap, Standing } from "#modules/race/helpers/standings.ts";

const formatGap = (gap: Gap | null) => {
  if (!gap) return "—";
  if ("laps" in gap) return `+${gap.laps} lap${gap.laps > 1 ? "s" : ""}`;
  return `+${(gap.ticks / TICKS_PER_SECOND).toFixed(2)} s`;
};

/** The standings: position, car, laps, last and best lap, gap to the leader. The best lap of all is green. */
export function StandingsTable({ rows }: { rows: readonly Standing[] }) {
  const laps = rows.map((row) => row.bestLap).filter((lap): lap is number => lap !== null);
  const bestOfAll = laps.length ? Math.min(...laps) : null;

  return (
    <table className="standings">
      <thead>
        <tr>
          <th>Pos</th>
          <th>Car</th>
          <th>Laps</th>
          <th>Last</th>
          <th>Best</th>
          <th>Gap</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => {
          const color = carColor(row.carId);
          return (
            <tr key={row.carId} style={{ "--car": color.css } as CSSProperties}>
              <td className="pos">{i + 1}</td>
              <td>
                <span className="dot" />
                Car {row.carId} · {color.name}
                {row.finished && <span className="flag-done" role="img" aria-label="Finished" title="Finished" />}
              </td>
              <td>{row.laps}</td>
              <td>{formatLap(row.lastLap)}</td>
              <td className={row.bestLap !== null && row.bestLap === bestOfAll ? "best" : undefined}>
                {formatLap(row.bestLap)}
              </td>
              <td>{formatGap(row.gap)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
