import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CountdownOverlay } from "#modules/race/components/countdown-overlay.tsx";

afterEach(cleanup);

describe("CountdownOverlay", () => {
  it("goes from 5 red lights straight to green, with no render without the gantry", () => {
    const seen: string[] = [];
    const { rerender } = render(<CountdownOverlay lights={{ lit: 5, total: 5 }} onCancel={() => {}} />);
    seen.push(screen.getByRole("img").getAttribute("aria-label") ?? "");
    rerender(<CountdownOverlay lights={null} onCancel={() => {}} />);
    seen.push(screen.getByRole("img").getAttribute("aria-label") ?? "");

    expect(seen).toEqual(["5 feux sur 5", "Feux verts : partez"]);
  });

  it("shows nothing when the lights are cancelled before the last one", () => {
    const { rerender, container } = render(<CountdownOverlay lights={{ lit: 2, total: 5 }} onCancel={() => {}} />);
    rerender(<CountdownOverlay lights={null} onCancel={() => {}} />);

    expect(container.innerHTML).toBe("");
  });
});
