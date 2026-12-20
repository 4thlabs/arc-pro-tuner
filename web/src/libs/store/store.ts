import { createStore, type StoreApi } from "zustand/vanilla";

/** A Zustand store, to read: what Zustand's `useStore` takes. */
export type ReadonlyStore<T> = Pick<StoreApi<T>, "getState" | "getInitialState" | "subscribe">;

/**
 * State that changes over time, kept in a Zustand store, which React reads with `useStore`: the state is replaced,
 * never mutated, so a component that selects a piece of it renders again only when that piece changes. A class
 * extends it, and its methods are the only way to change the state: each controller has a store of its own.
 */
export class Store<T> {
  readonly #store: StoreApi<T>;

  constructor(initial: T) {
    this.#store = createStore<T>()(() => initial);
  }

  /** The Zustand store, to read. */
  get store(): ReadonlyStore<T> {
    return this.#store;
  }

  get state(): T {
    return this.#store.getState();
  }

  /** Calls `listener` after each change; returns the function that stops it. */
  subscribe = (listener: () => void): (() => void) => this.#store.subscribe(() => listener());

  protected setState(next: T) {
    // Replaced, not merged; Zustand tells the listeners only if it changed (`Object.is`).
    this.#store.setState(next, true);
  }
}
