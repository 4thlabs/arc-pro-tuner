import { useEffect, useState } from "react";

/**
 * A field's value while the user edits it. The state shows what the storage keeps, which comes back a few ms after a
 * change: until then, a controlled input would jump back to the old value. The draft is shown instead, until the
 * storage gives the same value back, or the field loses the focus (the value kept is then shown, whatever it is).
 */
export function useDraft<T>(kept: T): { shown: T; edit: (value: T) => void; done: () => void } {
  const [draft, setDraft] = useState<{ value: T } | null>(null);
  useEffect(() => {
    if (draft && Object.is(draft.value, kept)) setDraft(null);
  }, [draft, kept]);
  return { shown: draft ? draft.value : kept, edit: (value) => setDraft({ value }), done: () => setDraft(null) };
}
