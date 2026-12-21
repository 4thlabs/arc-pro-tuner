import { useLayoutEditor, useLayoutEditorState } from "#modules/layout/hooks/use-layout.ts";

/** What can be done to the selected piece, with its key; and clearing the table. */
export function LayoutTools() {
  const editor = useLayoutEditor();
  const none = useLayoutEditorState((state) => state.selected === null);
  const empty = useLayoutEditorState((state) => state.pieces.length === 0);

  return (
    <div className="layout-tools">
      <button type="button" disabled={none} onClick={() => editor.rotate(1)} title="R, Shift+R the other way">
        Rotate
      </button>
      <button type="button" disabled={none} onClick={() => editor.flip()} title="F: a curve turns the other way">
        Flip
      </button>
      <button type="button" disabled={none} onClick={() => editor.remove()} title="Delete">
        Delete
      </button>
      <div className="spacer" />
      <button type="button" className="danger" disabled={empty} onClick={() => editor.clear()}>
        Clear
      </button>
    </div>
  );
}
