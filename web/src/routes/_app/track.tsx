import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { checkLayout, type GeneratorOptions, randomSeed } from "#libs/layout";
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
  sameGeneration,
  searchOf,
} from "#modules/layout/helpers/generator-params.ts";
import {
  useLayoutEditor,
  useLayoutEditorState,
  useLayoutLibrary,
  useLayoutLibraryState,
} from "#modules/layout/hooks/use-layout.ts";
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
  const generated = useLayoutEditorState((state) => state.generated);
  const inventory = useLayoutLibraryState((state) => state.inventory);
  const check = useMemo(() => checkLayout(pieces), [pieces]);
  // The form keeps its own values once shown.
  const [initial] = useState((): GeneratorParams => ({
    ...DEFAULT_PARAMS,
    seed: editor.state.seed ?? randomSeed(),
    ...search,
  }));
  // The generation the link stands for: the one of the layout on the table, if the link gives that layout again (all its
  // parameters, with the pieces owned); null otherwise. The link must never stand for another layout: a copy of it
  // would give another one.
  const linked = useRef<GeneratorOptions | null>(
    search.seed !== undefined &&
      editor.state.generated !== null &&
      sameGeneration(editor.state.generated, generatorOptions(initial, library.state.inventory))
      ? editor.state.generated
      : null,
  );
  useLayoutShortcuts(editor);

  const generate = (params: GeneratorParams) => {
    if (!editor.generate(generatorOptions(params, library.state.inventory))) return;
    linked.current = editor.state.generated;
    void navigate({ search: params, replace: true });
  };

  // A shared link: its layout is generated when the page opens on an empty table, as it does in a new tab. A layout on
  // the table is never replaced by a link: an older entry of the history can hold one, reached with Back.
  useEffect(() => {
    if (search.seed === undefined || linked.current !== null || editor.state.pieces.length > 0) return;
    if (editor.generate(generatorOptions(initial, library.state.inventory))) linked.current = editor.state.generated;
  }, []);

  // The link no longer gives the layout on the table (changed, cleared, another loaded, the pieces owned changed, or
  // the link's generation failed): it loses the generator's parameters. The editor's and the library's states are read
  // as they are now: the effect above may have just generated.
  useEffect(() => {
    const current = editor.state.generated;
    const stands =
      linked.current !== null &&
      linked.current === current &&
      sameGeneration(current, { ...current, inventory: library.state.inventory });
    if (search.seed === undefined || stands) return;
    linked.current = null;
    void navigate({ search: {}, replace: true });
  }, [editor, library, navigate, search.seed, generated, inventory]);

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
