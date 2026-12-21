import { createContext, use } from "react";
import { useStore } from "#modules/common/hooks/use-store.ts";
import type { LayoutEditor, LayoutEditorState } from "#modules/layout/api/layout-editor.ts";
import type { LayoutLibrary, LayoutLibraryState } from "#modules/layout/api/layout-library.ts";

export const LayoutEditorContext = createContext<LayoutEditor | null>(null);
export const LayoutLibraryContext = createContext<LayoutLibrary | null>(null);

/** The layout being edited, which `AppProviders` provides. */
export function useLayoutEditor(): LayoutEditor {
  const editor = use(LayoutEditorContext);
  if (!editor) throw new Error("useLayoutEditor outside AppProviders");
  return editor;
}

/** A piece of the edited layout's state, read again when it changes. */
export function useLayoutEditorState<S>(select: (state: LayoutEditorState) => S): S {
  return useStore(useLayoutEditor(), select);
}

/** The user's track pieces and saved layouts, which `AppProviders` provides. */
export function useLayoutLibrary(): LayoutLibrary {
  const library = use(LayoutLibraryContext);
  if (!library) throw new Error("useLayoutLibrary outside AppProviders");
  return library;
}

/** A piece of the library's state, read again when it changes. */
export function useLayoutLibraryState<S>(select: (state: LayoutLibraryState) => S): S {
  return useStore(useLayoutLibrary(), select);
}
