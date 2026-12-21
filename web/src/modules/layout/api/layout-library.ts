import { type LaidPiece, POWERBASE_REF } from "#libs/layout";
import { Store } from "#libs/store";
import {
  clampCount,
  type Inventory,
  LAYOUT_NAME_MAX,
  type SavedLayout,
  sanitizeInventory,
  sanitizeLayouts,
} from "#modules/layout/helpers/layout-records.ts";

// The keys of the browser's storage, until the personal data has a storage of its own (#17).
const INVENTORY_KEY = "arc-tuner/track-pieces/v1";
const LAYOUTS_KEY = "arc-tuner/layouts/v1";

/** Before the user counts their pieces: the powerbase, which this page is for. */
const FIRST_INVENTORY: Inventory = { [POWERBASE_REF]: 1 };

/** The pieces the user owns, and the layouts they saved. */
export type LayoutLibraryState = { inventory: Inventory; layouts: readonly SavedLayout[] };

/**
 * The user's track pieces and saved layouts, kept in the browser's storage. Another tab's changes are not followed: the
 * last tab to save wins.
 */
export class LayoutLibrary extends Store<LayoutLibraryState> {
  readonly #storage: Storage;
  readonly #now: () => Date;

  constructor(storage: Storage, now: () => Date = () => new Date()) {
    super({ inventory: loadInventory(storage), layouts: load(storage, LAYOUTS_KEY, sanitizeLayouts) ?? [] });
    this.#storage = storage;
    this.#now = now;
  }

  /** How many pieces of `ref` the user owns. */
  setCount(ref: string, count: number) {
    const inventory = { ...this.state.inventory, [ref]: clampCount(count) };
    this.setState({ ...this.state, inventory });
    this.#storage.setItem(INVENTORY_KEY, JSON.stringify(inventory));
  }

  /** The saved layout named `name`, if there is one. */
  layoutNamed(name: string): SavedLayout | undefined {
    const trimmed = name.trim();
    return this.state.layouts.find((layout) => layout.name === trimmed);
  }

  /** Saves a layout under `name`: one saved under the same name is replaced. */
  save(name: string, pieces: readonly LaidPiece[], seed: number | null): SavedLayout {
    const trimmed = name.trim().slice(0, LAYOUT_NAME_MAX);
    const existing = this.layoutNamed(trimmed);
    const layout: SavedLayout = {
      id: existing?.id ?? newId(),
      name: trimmed,
      pieces: [...pieces],
      saved: this.#now().toISOString(),
      ...(seed === null ? {} : { seed }),
    };
    const layouts = existing
      ? this.state.layouts.map((other) => (other.id === existing.id ? layout : other))
      : [...this.state.layouts, layout];
    this.#setLayouts(layouts);
    return layout;
  }

  /** Removes the saved layout `id`. */
  remove(id: string) {
    this.#setLayouts(this.state.layouts.filter((layout) => layout.id !== id));
  }

  #setLayouts(layouts: readonly SavedLayout[]) {
    this.setState({ ...this.state, layouts });
    this.#storage.setItem(LAYOUTS_KEY, JSON.stringify(layouts));
  }
}

function loadInventory(storage: Storage): Inventory {
  return load(storage, INVENTORY_KEY, sanitizeInventory) ?? FIRST_INVENTORY;
}

function load<T>(storage: Storage, key: string, sanitize: (raw: unknown) => T): T | null {
  try {
    const raw = storage.getItem(key);
    return raw === null ? null : sanitize(JSON.parse(raw));
  } catch {
    // Not JSON: as if nothing was kept.
    return null;
  }
}

function newId(): string {
  // Not `crypto.randomUUID()`: it is missing on a page served over plain http, as the debug server on a LAN.
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
