import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppProviders } from "#app-providers.tsx";
import { defaultCars, presetProfile } from "#modules/tuning/helpers/car-settings.ts";
import { exportJson } from "#modules/tuning/helpers/export-file.ts";
import { createPage } from "#page.ts";

beforeEach(() => localStorage.clear());
// Vitest runs without globals: Testing Library does not clean up by itself.
afterEach(cleanup);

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

  it("saves a profile in this browser under the name typed in the card", async () => {
    const { tuning } = await renderPage();
    const card = document.querySelector(".card") as HTMLElement;

    fireEvent.click(within(card).getByRole("button", { name: "Enregistrer le profil" }));
    fireEvent.change(within(card).getByLabelText("Nom"), { target: { value: " Pluie/soir " } });
    fireEvent.click(within(card).getByRole("button", { name: "OK" }));

    expect(tuning.state.cars[0]?.preset).toBe("user:Pluie/soir");
    expect(JSON.parse(localStorage.getItem("arc-tuner/presets/v1") ?? "{}")["Pluie/soir"]).toMatchObject({ max: 100 });
    expect(within(card).getByRole("button", { name: "Supprimer « Pluie/soir »" })).toBeTruthy();
  });

  it("removes a profile once confirmed in the card", async () => {
    localStorage.setItem("arc-tuner/presets/v1", JSON.stringify({ Pluie: presetProfile("soft") }));
    localStorage.setItem("arc-tuner/settings/v1", JSON.stringify({ cars: Array(6).fill({ preset: "user:Pluie" }) }));
    const { tuning } = await renderPage();
    const card = document.querySelector(".card") as HTMLElement;

    fireEvent.click(await within(card).findByRole("button", { name: "Supprimer « Pluie »" }));
    fireEvent.click(within(card).getByRole("button", { name: "Supprimer" }));

    expect(tuning.state.presets).toEqual({});
    expect(localStorage.getItem("arc-tuner/presets/v1")).toBe("{}");
    expect(tuning.state.cars[0]?.preset).toBe("custom");
  });

  it("imports a file: its profiles join the others, its cars replace the 6 cars", async () => {
    localStorage.setItem("arc-tuner/presets/v1", JSON.stringify({ Sec: presetProfile("punchy") }));
    const { tuning, log } = await renderPage();
    const cars = defaultCars().map((car) => ({ ...car, power: 40 }));
    const file = new File([exportJson(cars, { Pluie: presetProfile("soft") })], "x.json");

    const input = document.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(Object.keys(tuning.state.presets).sort()).toEqual(["Pluie", "Sec"]));
    expect(tuning.state.cars[0]?.power).toBe(40);
    expect(log.state.at(-1)?.message).toBe("Import : 1 profil(s) et réglages des 6 voitures");
  });
});
