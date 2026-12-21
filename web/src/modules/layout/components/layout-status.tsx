import { type LayoutCheck, pieceOf } from "#libs/layout";
import { useLayoutLibraryState } from "#modules/layout/hooks/use-layout.ts";

/** The layout's pieces and length, and what is right or wrong with it. */
export function LayoutStatus({ check }: { check: LayoutCheck }) {
  const inventory = useLayoutLibraryState((state) => state.inventory);
  const pieces = Object.values(check.counts).reduce((sum, count) => sum + count, 0);
  const short = Object.entries(check.counts).filter(([ref, count]) => count > (inventory[ref] ?? 0));

  const items: [boolean, string][] = [
    [
      check.closed,
      check.closed
        ? "Closed loop"
        : check.freeEnds.length > 0
          ? `Open: ${check.freeEnds.length} free ends`
          : "Not a single loop",
    ],
    [check.overlapping.length === 0, check.overlapping.length === 0 ? "No overlap" : `${check.overlapping.length} pieces overlap`],
    [check.powerbases === 1, check.powerbases === 1 ? "One powerbase" : `${check.powerbases} powerbases: one is needed`],
    [
      short.length === 0,
      short.length === 0
        ? "Pieces owned"
        : `More than owned: ${short.map(([ref, count]) => `${pieceOf(ref)?.name ?? ref} ×${count - (inventory[ref] ?? 0)}`).join(", ")}`,
    ],
  ];

  return (
    <div className="layout-status">
      <span className="figures">
        <b>{pieces}</b> pieces · <b>{(check.length / 1000).toFixed(2)}</b> m
      </span>
      {pieces > 0 && (
        <ul>
          {items.map(([ok, text]) => (
            <li key={text} className={ok ? "ok" : "bad"}>
              {ok ? "✓" : "✗"} {text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
