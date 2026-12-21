import { type FormEvent, useState } from "react";
import { IconButton } from "#modules/common/components/icon-button.tsx";
import { useEventLog } from "#modules/common/hooks/use-event-log.ts";
import { LAYOUT_NAME_MAX } from "#modules/layout/helpers/layout-records.ts";
import {
  useLayoutEditor,
  useLayoutEditorState,
  useLayoutLibrary,
  useLayoutLibraryState,
} from "#modules/layout/hooks/use-layout.ts";

/** Saves the layout under a name, and lists the saved ones, to load or remove. */
export function LayoutFiles() {
  const editor = useLayoutEditor();
  const library = useLayoutLibrary();
  const log = useEventLog();
  const layouts = useLayoutLibraryState((state) => state.layouts);
  const loadedName = useLayoutEditorState((state) => state.name);
  const empty = useLayoutEditorState((state) => state.pieces.length === 0);
  // The name typed, or the loaded layout's until one is typed.
  const [typed, setTyped] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const name = (typed ?? loadedName).trim();
  const replaces = name !== "" && library.layoutNamed(name) !== undefined;

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!name || empty) return;
    if (!library.save(name, editor.laidPieces(), editor.state.seed)) return;
    editor.saved(name);
    setTyped(null);
    log.add(`Layout “${name}” saved`, "ok");
  };

  const remove = (id: string, layoutName: string) => {
    setRemoving(null);
    if (library.remove(id)) log.add(`Layout “${layoutName}” removed`);
  };

  return (
    <section className="layout-files">
      <form onSubmit={save}>
        <input
          type="text"
          aria-label="Layout name"
          placeholder="Layout name"
          maxLength={LAYOUT_NAME_MAX}
          value={typed ?? loadedName}
          onChange={(event) => setTyped(event.target.value)}
        />
        <button type="submit" className={replaces ? "danger" : "go"} disabled={!name || empty}>
          {replaces ? "Replace" : "Save"}
        </button>
      </form>
      {layouts.length > 0 && (
        <ul>
          {layouts.map((layout) => (
            <li key={layout.id}>
              {removing === layout.id ? (
                <>
                  <span className="name">Remove “{layout.name}”?</span>
                  <button type="button" className="danger" onClick={() => remove(layout.id, layout.name)}>
                    Remove
                  </button>
                  <IconButton label="Cancel" icon="close" onClick={() => setRemoving(null)} />
                </>
              ) : (
                <>
                  <span className="name">
                    {layout.name} <small>{layout.pieces.length} pieces</small>
                  </span>
                  <button
                    type="button"
                    aria-label={`Load ${layout.name}`}
                    onClick={() => {
                      editor.load(layout);
                      setTyped(null);
                    }}
                  >
                    Load
                  </button>
                  <IconButton label={`Remove ${layout.name}`} icon="trash" onClick={() => setRemoving(layout.id)} />
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
