/**
 * State that changes over time, read by React with `useStore`: the state is replaced, never mutated, so a component
 * that selects a piece of it renders again only when that piece changes.
 */
export class Store<T> {
  #state: T;
  #listeners = new Set<() => void>();

  constructor(initial: T) {
    this.#state = initial;
  }

  get state(): T {
    return this.#state;
  }

  /** Calls `listener` after each change; returns the function that stops it. */
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  protected setState(next: T) {
    if (Object.is(next, this.#state)) return;
    this.#state = next;
    for (const listener of this.#listeners) listener();
  }
}
