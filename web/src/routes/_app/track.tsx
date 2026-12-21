import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { checkLayout, randomSeed } from "#libs/layout";
import { GeneratorForm } from "#modules/layout/components/generator-form.tsx";
import { LayoutCanvas } from "#modules/layout/components/layout-canvas.tsx";
import { LayoutFiles } from "#modules/layout/components/layout-files.tsx";
import { LayoutStatus } from "#modules/layout/components/layout-status.tsx";
import { LayoutTools } from "#modules/layout/components/layout-tools.tsx";
import { PiecePalette } from "#modules/layout/components/piece-palette.tsx";
import {
  DEFAULT_PARAMS,
  type GeneratorParams,
  generatorOptions,
  searchOf,
} from "#modules/layout/helpers/generator-params.ts";
import { useLayoutEditor, useLayoutEditorState, useLayoutLibrary } from "#modules/layout/hooks/use-layout.ts";
import { useLayoutShortcuts } from "#modules/layout/hooks/use-layout-shortcuts.ts";

export const Route = createFileRoute("/_app/track")({
  // The generator's parameters, to share a generated layout by its link.
  validateSearch: searchOf,
  component: TrackPage,
});

/** The layout editor: the table, the pieces, the generator, the saved layouts. */
function TrackPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const editor = useLayoutEditor();
  const library = useLayoutLibrary();
  const pieces = useLayoutEditorState((state) => state.pieces);
  const revision = useLayoutEditorState((state) => state.revision);
  const seed = useLayoutEditorState((state) => state.seed);
  const check = useMemo(() => checkLayout(pieces), [pieces]);
  // The form keeps its own values once shown.
  const [initial] = useState((): GeneratorParams => ({
    ...DEFAULT_PARAMS,
    seed: editor.state.seed ?? randomSeed(),
    ...search,
  }));
  // The revision of the layout the link's parameters generate, while it is on the table as generated; null when the
  // link has none. The link must never stand for another layout: opened again (Back), it would replace it.
  const linked = useRef<number | null>(
    search.seed !== undefined && search.seed === editor.state.seed ? editor.state.revision : null,
  );
  useLayoutShortcuts(editor);

  const generate = (params: GeneratorParams) => {
    if (!editor.generate(generatorOptions(params, library.state.inventory))) return;
    linked.current = editor.state.revision;
    void navigate({ search: params, replace: true });
  };

  // A shared link: its layout is generated when the page opens on an empty table, as it does in a new tab. A layout on
  // the table is never replaced by a link: an older entry of the history can hold one, reached with Back.
  useEffect(() => {
    if (search.seed === undefined || linked.current !== null || editor.state.pieces.length > 0) return;
    if (editor.generate(generatorOptions(initial, library.state.inventory))) linked.current = editor.state.revision;
  }, []);

  // The layout on the table is no longer the link's (changed, cleared, another loaded, or the link's failed): the
  // link loses the generator's parameters. The editor's state is read as it is now: the effect above may have just
  // generated.
  useEffect(() => {
    const { revision: now, seed: generated } = editor.state;
    if (search.seed === undefined || (linked.current === now && generated !== null)) return;
    linked.current = null;
    void navigate({ search: {}, replace: true });
  }, [editor, navigate, search.seed, revision, seed]);

  return (
    <main className="track-page">
      <section className="track-board">
        <LayoutTools />
        <LayoutCanvas key={revision} check={check} />
        <LayoutStatus check={check} />
      </section>
      <aside className="track-side">
        <h3>Generate</h3>
        <GeneratorForm initial={initial} onGenerate={generate} />
        <h3>Saved layouts</h3>
        <LayoutFiles />
        <h3>Pieces</h3>
        <PiecePalette counts={check.counts} />
      </aside>
    </main>
  );
}
