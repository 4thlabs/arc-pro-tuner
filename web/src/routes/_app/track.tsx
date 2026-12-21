import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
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
  const check = useMemo(() => checkLayout(pieces), [pieces]);
  // The form keeps its own values once shown.
  const [initial] = useState((): GeneratorParams => ({
    ...DEFAULT_PARAMS,
    seed: editor.state.seed ?? randomSeed(),
    ...search,
  }));
  useLayoutShortcuts(editor);

  const generate = (params: GeneratorParams) => {
    editor.generate(generatorOptions(params, library.state.inventory));
    void navigate({ search: params, replace: true });
  };

  // A shared link: its layout is generated when the page opens, unless it is the one on the table already. Only then:
  // the generator's form changes the link after it generates.
  useEffect(() => {
    if (initial.seed !== editor.state.seed && search.seed !== undefined) {
      editor.generate(generatorOptions(initial, library.state.inventory));
    }
  }, []);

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
