import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CountdownOverlay } from "#modules/race/components/countdown-overlay.tsx";

afterEach(cleanup);

const PLAN = [1000, 2000, 3000, 4000, 5000, 6000];

describe("CountdownOverlay", () => {
  it("goes from 5 red lights straight to green, with no render without the gantry", () => {
    const seen: string[] = [];
    const { rerender } = render(<CountdownOverlay lights={{ lit: 5, total: 5, plan: PLAN }} greens={0} onCancel={() => {}} />);
    seen.push(screen.getByRole("img").getAttribute("aria-label") ?? "");
    rerender(<CountdownOverlay lights={null} greens={1} onCancel={() => {}} />);
    seen.push(screen.getByRole("img").getAttribute("aria-label") ?? "");

    expect(seen).toEqual(["5 feux sur 5", "Feux verts : partez"]);
  });

  it("shows nothing when the lights are cancelled, even with all of them lit", () => {
    for (const lit of [2, 5]) {
      const { rerender, container } = render(
        <CountdownOverlay lights={{ lit, total: 5, plan: PLAN }} greens={0} onCancel={() => {}} />,
      );
      rerender(<CountdownOverlay lights={null} greens={0} onCancel={() => {}} />);

      expect(container.innerHTML).toBe("");
      cleanup();
    }
  });
});
