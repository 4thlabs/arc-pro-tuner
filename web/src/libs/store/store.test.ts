import { describe, expect, it } from "vitest";
import { Store } from "./store.ts";

/** A store whose state only its method changes, as a controller's. */
class Counter extends Store<{ count: number }> {
  constructor() {
    super({ count: 0 });
  }

  set(count: number) {
    this.setState(count === this.state.count ? this.state : { count });
  }
}

describe("Store", () => {
  it("replaces the state, and tells the listeners only when it changed", () => {
    const counter = new Counter();
    let told = 0;
    const stop = counter.subscribe(() => told++);

    counter.set(1);
    counter.set(1);

    expect(counter.state).toEqual({ count: 1 });
    expect(counter.store.getState()).toBe(counter.state);
    expect(told).toBe(1);

    stop();
    counter.set(2);
    expect(told).toBe(1);
  });
});
