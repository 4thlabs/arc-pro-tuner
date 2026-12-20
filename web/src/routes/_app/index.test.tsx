import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProviders } from "#app-providers.tsx";
import { defaultCars, presetProfile } from "#modules/tuning/helpers/car-settings.ts";
import { exportJson } from "#modules/tuning/helpers/export-file.ts";
import { createPage } from "#page.ts";

type Saved = Record<string, unknown>;

/** The server's profiles, behind a fetch that answers the routes of `/api/profiles`; a PUT of `failing` answers 500. */
function fakeServer(saved: Saved = {}, failing: readonly string[] = []) {
  const requests: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? "GET";
      requests.push(`${method} ${url}`);
      const name = decodeURIComponent(url.replace("/api/profiles/", ""));
      if (method === "GET") return Response.json({ ...saved });
      if (method === "PUT" && failing.includes(name)) return Response.json({ title: "disk full" }, { status: 500 });
      if (method === "PUT") saved[name] = JSON.parse(String(init.body));
      if (method === "DELETE") delete saved[name];
      return new Response(null, { status: 204 });
    }),
  );
  return { saved, requests };
}

beforeEach(() => localStorage.clear());
// Vitest runs without globals: Testing Library does not clean up by itself.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function renderPage() {
  const { router, ...services } = createPage({ history: createMemoryHistory({ initialEntries: ["/"] }) });
  render(
    <AppProviders {...services}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  await screen.findByText("Voiture 1 · rouge");
  return services;
}

describe("the settings page", () => {
  beforeEach(() => void fakeServer());

  it("shows the 6 cars", async () => {
    await renderPage();

    for (const name of ["rouge", "verte", "bleue", "jaune", "orange", "blanche"]) {
      expect(screen.getByText(new RegExp(`· ${name}$`))).toBeTruthy();
    }
  });

  it("keeps a moved slider, and the curve becomes custom", async () => {
    const { tuning } = await renderPage();
    const sliders = document.querySelector(".card")?.querySelectorAll<HTMLInputElement>('input[type="range"]') ?? [];
    // Puissance, Frein, Pace car, Zone morte, Départ, Max, Courbe
    fireEvent.change(sliders[5] as HTMLInputElement, { target: { value: "60" } });

    expect(tuning.state.cars[0]?.max).toBe(60);
    expect(tuning.state.cars[0]?.preset).toBe("custom");
    expect(localStorage.getItem("arc-tuner/settings/v1")).toContain('"max":60');
  });

  it("applies a preset from the list", async () => {
    const { tuning } = await renderPage();
    const select = document.querySelector<HTMLSelectElement>(".card select");
    fireEvent.change(select as HTMLSelectElement, { target: { value: "beginner" } });

    expect(tuning.state.cars[0]).toMatchObject({ preset: "beginner", max: 50, deadzone: 3 });
  });

  it("saves a profile on the server under the name typed in the card", async () => {
    const server = fakeServer();
    const { tuning } = await renderPage();
    const card = document.querySelector(".card") as HTMLElement;

    fireEvent.click(within(card).getByRole("button", { name: "Enregistrer le profil" }));
    fireEvent.change(within(card).getByLabelText("Nom"), { target: { value: " Pluie/soir " } });
    fireEvent.click(within(card).getByRole("button", { name: "OK" }));

    await waitFor(() => expect(tuning.state.cars[0]?.preset).toBe("user:Pluie/soir"));
    expect(server.requests).toContain("PUT /api/profiles/Pluie%2Fsoir");
    expect(server.saved["Pluie/soir"]).toMatchObject({ max: 100 });
    expect(within(card).getByRole("button", { name: "Supprimer « Pluie/soir »" })).toBeTruthy();
  });

  it("removes a profile once confirmed in the card", async () => {
    const server = fakeServer({ Pluie: presetProfile("soft") });
    localStorage.setItem("arc-tuner/settings/v1", JSON.stringify({ cars: Array(6).fill({ preset: "user:Pluie" }) }));
    const { tuning } = await renderPage();
    const card = document.querySelector(".card") as HTMLElement;

    fireEvent.click(await within(card).findByRole("button", { name: "Supprimer « Pluie »" }));
    fireEvent.click(within(card).getByRole("button", { name: "Supprimer" }));

    await waitFor(() => expect(server.saved).toEqual({}));
    expect(tuning.state.cars[0]?.preset).toBe("custom");
  });

  it("sends the profiles of the first page to the server, once", async () => {
    const server = fakeServer();
    localStorage.setItem("arc-tuner/presets/v1", JSON.stringify({ Pluie: { max: 60 } }));
    await renderPage();

    await waitFor(() => expect(localStorage.getItem("arc-tuner/presets/v1")).toBeNull());
    expect(server.saved.Pluie).toMatchObject({ max: 60 });
  });

  it("reads the server's profiles again after an import it took only in part, and leaves the cars", async () => {
    const server = fakeServer({}, ["Pluie"]);
    const { tuning, log } = await renderPage();
    const cars = defaultCars().map((car) => ({ ...car, power: 40 }));
    const file = new File([exportJson(cars, { Pluie: presetProfile("soft"), Sec: presetProfile("punchy") })], "x.json");

    const input = document.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(Object.keys(tuning.state.presets)).toEqual(["Sec"]));
    expect(server.saved).toHaveProperty("Sec");
    expect(tuning.state.cars[0]?.power).not.toBe(40);
    expect(log.state.at(-1)?.message).toMatch(/^Import partiel : 1 profil\(s\) sur 2/);
  });

  it("keeps a car's profile from this browser while the server refuses it", async () => {
    const server = fakeServer({}, ["Pluie"]);
    localStorage.setItem("arc-tuner/presets/v1", JSON.stringify({ Pluie: { max: 60 } }));
    localStorage.setItem("arc-tuner/settings/v1", JSON.stringify({ cars: Array(6).fill({ preset: "user:Pluie" }) }));
    const { tuning, queryClient } = await renderPage();
    await waitFor(() => expect(server.requests).toContain("PUT /api/profiles/Pluie"));

    // The server's profiles change: they come again, without "Pluie".
    server.saved.Sec = presetProfile("soft");
    await queryClient.invalidateQueries();

    await waitFor(() => expect(Object.keys(tuning.state.presets)).toEqual(["Sec", "Pluie"]));
    expect(tuning.state.cars[0]?.preset).toBe("user:Pluie");
    expect(localStorage.getItem("arc-tuner/presets/v1")).not.toBeNull();
    await waitFor(() => expect(server.requests.filter((r) => r === "PUT /api/profiles/Pluie")).toHaveLength(2));
  });
});
