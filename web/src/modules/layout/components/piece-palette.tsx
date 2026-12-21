import type { DragEvent } from "react";
import { PIECES, type PieceSpec } from "#libs/layout";
import { PIECE_DRAG_TYPE } from "#modules/layout/components/layout-canvas.tsx";
import { COUNT_MAX } from "#modules/layout/helpers/layout-records.ts";
import { useLayoutEditor, useLayoutLibrary, useLayoutLibraryState } from "#modules/layout/hooks/use-layout.ts";

/**
 * The pieces of the catalog: how many the layout uses and how many the user owns, which they set here. A piece is added
 * by its button, after the selected piece, or dragged onto the table.
 */
export function PiecePalette({ counts }: { counts: Readonly<Record<string, number>> }) {
  const editor = useLayoutEditor();
  const library = useLayoutLibrary();
  const inventory = useLayoutLibraryState((state) => state.inventory);

  const startDrag = (event: DragEvent, piece: PieceSpec) => {
    event.dataTransfer.setData(PIECE_DRAG_TYPE, piece.ref);
    event.dataTransfer.effectAllowed = "copy";
  };

  return (
    <table className="palette">
      <thead>
        <tr>
          <th>Piece</th>
          <th>Used</th>
          <th>Owned</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {PIECES.map((piece) => {
          const used = counts[piece.ref] ?? 0;
          const owned = inventory[piece.ref] ?? 0;
          return (
            <tr key={piece.ref} className={used > owned ? "short" : undefined}>
              <td>
                {piece.name} <small>{piece.ref}</small>
              </td>
              <td className="count">{used}</td>
              <td>
                <input
                  type="number"
                  min={0}
                  max={COUNT_MAX}
                  aria-label={`${piece.name} owned`}
                  value={owned}
                  onChange={(event) => library.setCount(piece.ref, Number(event.target.value))}
                />
              </td>
              <td>
                <button
                  type="button"
                  draggable
                  aria-label={`Add ${piece.name}`}
                  title="Add after the selected piece, or drag onto the table"
                  onClick={() => editor.add(piece.ref)}
                  onDragStart={(event) => startDrag(event, piece)}
                >
                  Add
                </button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
