import { useState } from "react";

/**
 * A field's value while the user edits it. The state shows what the storage keeps, once a change is written (a few
 * ms): until then, a controlled input would jump back to the old value. The draft is shown instead, until the change
 * it was given (`written`) is written or not (the state then shows what is kept), or, with no change, until the field
 * loses the focus.
 */
export function useDraft<T>(kept: T): {
  shown: T;
  edit: (value: T, written?: Promise<unknown>) => void;
  done: () => void;
} {
  const [draft, setDraft] = useState<{ value: T } | null>(null);
  const edit = (value: T, written?: Promise<unknown>) => {
    const mine = { value };
    setDraft(mine);
    // Only this edit's draft: a newer one stays until its own change is written.
    const clear = () => setDraft((current) => (current === mine ? null : current));
    written?.then(clear, clear);
  };
  return { shown: draft ? draft.value : kept, edit, done: () => setDraft(null) };
}
