import { useEffect } from "react";
import type { LayoutEditor } from "#modules/layout/api/layout-editor.ts";

/** The editor's keys, on the selected piece: R turns it (Shift+R back), F flips it, Delete removes it, Escape lets it go. */
export function useLayoutShortcuts(editor: LayoutEditor) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
      const actions: Record<string, () => void> = {
        r: () => editor.rotate(1),
        R: () => editor.rotate(-1),
        f: () => editor.flip(),
        F: () => editor.flip(),
        Delete: () => editor.remove(),
        Backspace: () => editor.remove(),
        Escape: () => editor.select(null),
      };
      const action = actions[event.key];
      if (!action) return;
      event.preventDefault();
      action();
    };
    globalThis.addEventListener("keydown", onKey);
    return () => globalThis.removeEventListener("keydown", onKey);
  }, [editor]);
}

/** Whether a key goes to a field being typed in, rather than to the editor. */
function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}
