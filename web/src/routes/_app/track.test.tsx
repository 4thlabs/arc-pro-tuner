import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppProviders } from "#app-providers.tsx";
import { createPage } from "#page.ts";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const OVAL = ["ARC Pro powerbase", ...Array(4).fill("R2 curve 45°"), "Standard straight", ...Array(4).fill("R2 curve 45°")];

async function renderTrack(url = "/track", before: (services: ReturnType<typeof createPage>) => void = () => {}) {
  const page = createPage({ history: createMemoryHistory({ initialEntries: [url] }) });
  before(page);
  const { router, ...services } = page;
  render(
    <AppProviders {...services}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  await screen.findByRole("application", { name: "Layout" });
  return { router, ...services };
}

function add(name: string) {
  fireEvent.click(screen.getByRole("button", { name: `Add ${name}` }));
}

describe("the track page", () => {
  it("builds an oval from the palette, and checks it against the pieces owned", async () => {
    await renderTrack();

    for (const name of OVAL) add(name);

    expect(screen.getByText("✓ Closed loop")).toBeTruthy();
    expect(screen.getByText("✓ No overlap")).toBeTruthy();
    expect(screen.getByText("✓ One powerbase")).toBeTruthy();
    expect(screen.getByText(/More than owned: R2 curve 45° ×8, Standard straight ×1/)).toBeTruthy();

    fireEvent.change(screen.getByRole("spinbutton", { name: "R2 curve 45° owned" }), { target: { value: "8" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Standard straight owned" }), { target: { value: "4" } });

    expect(screen.getByText("✓ Pieces owned")).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("arc-tuner/track-pieces/v1") ?? "{}")).toEqual({ C8435: 1, C8206: 8, C8205: 4 });
  });

  it("turns and removes the selected piece with the keys", async () => {
    const { editor } = await renderTrack();
    add("Standard straight");

    fireEvent.keyDown(window, { key: "r" });
    expect(editor.state.pieces[0]?.heading).toBe(1);
    fireEvent.keyDown(window, { key: "R" });
    expect(editor.state.pieces[0]?.heading).toBe(0);
    fireEvent.keyDown(window, { key: "Delete" });

    expect(editor.state.pieces).toEqual([]);
    expect(screen.queryByRole("button", { name: "Standard straight" })).toBeNull();
  });

  it("does not take the keys typed in a field", async () => {
    const { editor } = await renderTrack();
    add("Standard straight");

    fireEvent.keyDown(screen.getByRole("textbox", { name: "Layout name" }), { key: "Delete" });

    expect(editor.state.pieces).toHaveLength(1);
  });

  it("saves the layout under a name, and loads it again", async () => {
    const { editor } = await renderTrack();
    for (const name of OVAL) add(name);

    fireEvent.change(screen.getByRole("textbox", { name: "Layout name" }), { target: { value: "Oval" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(editor.state.pieces).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "Load Oval" }));

    expect(editor.state.pieces).toHaveLength(10);
    expect(screen.getByText("✓ Closed loop")).toBeTruthy();
    expect((screen.getByRole("textbox", { name: "Layout name" }) as HTMLInputElement).value).toBe("Oval");
  });

  it("generates the layout of a shared link, and puts a new one's seed in the link", async () => {
    localStorage.setItem("arc-tuner/track-pieces/v1", JSON.stringify({ C8435: 1, C8205: 3, C8206: 8 }));
    const { editor, router } = await renderTrack("/track?seed=5&pieces=12");

    expect(editor.state.seed).toBe(5);
    expect(screen.getByText("✓ Closed loop")).toBeTruthy();

    fireEvent.change(screen.getByRole("spinbutton", { name: "Seed" }), { target: { value: "9" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate from the seed" }));

    expect(editor.state.seed).toBe(9);
    await screen.findByText("✓ Closed loop");
    expect(router.state.location.search).toMatchObject({ seed: 9, pieces: 12, style: "fast" });
  });

  it("keeps the layout built by hand after Clear, when Back leads to the page again", async () => {
    localStorage.setItem("arc-tuner/track-pieces/v1", JSON.stringify({ C8435: 1, C8205: 3, C8206: 8 }));
    const { editor, router } = await renderTrack("/track?seed=5&pieces=12");
    expect(editor.state.seed).toBe(5);

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    add("Standard straight");
    await router.navigate({ to: "/race" });
    await screen.findByText("Start");
    router.history.back();
    await screen.findByRole("application", { name: "Layout" });

    expect(router.state.location.search).toEqual({});
    expect(editor.laidPieces()).toEqual([{ ref: "C8205", x: 0, y: 0, heading: 0, turn: "right" }]);
  });

  it("takes the generator out of the link once the layout changes, and does not put a failed one in it", async () => {
    localStorage.setItem("arc-tuner/track-pieces/v1", JSON.stringify({ C8435: 1, C8205: 3, C8206: 8 }));
    const { editor, router, log } = await renderTrack("/track?seed=5&pieces=12");

    fireEvent.keyDown(window, { key: "Escape" });
    add("Half straight");
    const pieces = editor.state.pieces;
    expect(editor.state.seed).toBeNull();
    await waitFor(() => expect(router.state.location.search).toEqual({}));

    fireEvent.change(screen.getByRole("spinbutton", { name: "ARC Pro powerbase owned" }), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate from the seed" }));

    expect(log.state[0]?.level).toBe("error");
    expect(editor.state.pieces).toBe(pieces);
    expect(router.state.location.search).toEqual({});
  });

  it("does not replace the layout on the table with a link's", async () => {
    localStorage.setItem("arc-tuner/track-pieces/v1", JSON.stringify({ C8435: 1, C8205: 3, C8206: 8 }));
    const { editor, router } = await renderTrack("/track?seed=5&pieces=12", ({ editor }) => editor.add("C8205"));

    expect(editor.state.pieces).toHaveLength(1);
    await waitFor(() => expect(router.state.location.search).toEqual({}));
  });

  it("does not keep a link with the same seed and other parameters than the layout on the table", async () => {
    localStorage.setItem("arc-tuner/track-pieces/v1", JSON.stringify({ C8435: 1, C8205: 6, C8206: 8, C8234: 8 }));
    const { editor, router } = await renderTrack("/track?seed=5&pieces=12");
    await router.navigate({ to: "/race" });
    await screen.findByText("Start");
    await router.navigate({ to: "/track" });
    await screen.findByRole("application", { name: "Layout" });

    fireEvent.change(screen.getByRole("spinbutton", { name: "Pieces, at most" }), { target: { value: "24" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Seed" }), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate from the seed" }));
    const pieces = editor.state.pieces;
    await waitFor(() => expect(router.state.location.search).toMatchObject({ seed: 5, pieces: 24 }));
    router.history.back();
    await screen.findByText("Start");
    router.history.back();
    await screen.findByRole("application", { name: "Layout" });

    await waitFor(() => expect(router.state.location.search).toEqual({}));
    expect(editor.state.pieces).toBe(pieces);
  });

  it("takes the generator out of the link when the pieces owned change: it would give another layout", async () => {
    localStorage.setItem("arc-tuner/track-pieces/v1", JSON.stringify({ C8435: 1, C8205: 3, C8206: 8 }));
    const { router } = await renderTrack("/track?seed=5&pieces=12");
    expect(router.state.location.search).toMatchObject({ seed: 5 });

    fireEvent.change(screen.getByRole("spinbutton", { name: "Half straight owned" }), { target: { value: "2" } });

    await waitFor(() => expect(router.state.location.search).toEqual({}));
  });
});
