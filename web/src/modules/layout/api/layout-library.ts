import { type LaidPiece, POWERBASE_REF } from "#libs/layout";
import { Store } from "#libs/store";
import type { EventLog } from "#modules/common/api/event-log.ts";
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
 * last tab to save wins. A change the storage refuses (full) is not made, and the log says so: the page never shows what
 * a reload would lose.
 */
export class LayoutLibrary extends Store<LayoutLibraryState> {
  readonly #storage: Storage;
  readonly #log: EventLog;
  readonly #now: () => Date;

  constructor(storage: Storage, log: EventLog, now: () => Date = () => new Date()) {
    super({ inventory: loadInventory(storage), layouts: load(storage, LAYOUTS_KEY, sanitizeLayouts) ?? [] });
    this.#storage = storage;
    this.#log = log;
    this.#now = now;
  }

  /** How many pieces of `ref` the user owns. */
  setCount(ref: string, count: number) {
    const inventory = { ...this.state.inventory, [ref]: clampCount(count) };
    if (this.#write(INVENTORY_KEY, inventory, "Pieces owned not saved")) this.setState({ ...this.state, inventory });
  }

  /** The saved layout named `name`, if there is one. */
  layoutNamed(name: string): SavedLayout | undefined {
    const trimmed = name.trim();
    return this.state.layouts.find((layout) => layout.name === trimmed);
  }

  /** Saves a layout under `name`: one saved under the same name is replaced. Null if the storage refused it. */
  save(name: string, pieces: readonly LaidPiece[], seed: number | null): SavedLayout | null {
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
    return this.#setLayouts(layouts, `Layout “${trimmed}” not saved`) ? layout : null;
  }

  /** Removes the saved layout `id`. Returns whether it is removed: the storage may refuse the change. */
  remove(id: string): boolean {
    const removed = this.state.layouts.find((layout) => layout.id === id);
    const layouts = this.state.layouts.filter((layout) => layout !== removed);
    return this.#setLayouts(layouts, `Layout “${removed?.name ?? id}” not removed`);
  }

  #setLayouts(layouts: readonly SavedLayout[], failure: string): boolean {
    if (!this.#write(LAYOUTS_KEY, layouts, failure)) return false;
    this.setState({ ...this.state, layouts });
    return true;
  }

  /** Writes `value` at `key`, before the state shows it; if the storage refuses it, logs `failure` and why. */
  #write(key: string, value: unknown, failure: string): boolean {
    try {
      this.#storage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      const reason = error instanceof Error ? error.name : String(error);
      this.#log.add(`${failure}: the browser's storage refused it (${reason}). Remove saved layouts to make room`, "error");
      return false;
    }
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
