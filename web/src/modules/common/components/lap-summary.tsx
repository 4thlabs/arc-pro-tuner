import { formatLap } from "#modules/common/helpers/format-lap.ts";

/** How many of the last laps are listed. */
const LAP_HISTORY = 5;

/** A car's lap count, last and best lap, and its last laps, newest first, the best in green. */
export function LapSummary({ laps }: { laps: readonly number[] }) {
  const best = laps.length ? Math.min(...laps) : null;
  const recent = laps
    .map((lap, i) => ({ lap, number: i + 1 }))
    .slice(-LAP_HISTORY)
    .reverse();

  return (
    <>
      <div className="laps">
        <span>
          {laps.length} tour{laps.length > 1 ? "s" : ""}
        </span>
        <span>
          dernier <b>{formatLap(laps.at(-1))}</b>
        </span>
        <span>
          meilleur <b>{formatLap(best)}</b>
        </span>
      </div>
      <ol className="lap-list">
        {recent.map(({ lap, number }) => (
          <li key={number} className={lap === best ? "best" : undefined}>
            {number}. {formatLap(lap)}
          </li>
        ))}
      </ol>
    </>
  );
}
