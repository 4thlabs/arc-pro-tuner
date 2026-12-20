import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppProviders } from "#app-providers.tsx";
import { emptySnapshot, type Persistence, PersonalStorage, type StorageSnapshot } from "#libs/storage";
import { exportJson } from "#modules/backup/helpers/export-file.ts";
import { defaultCars, presetProfile } from "#modules/tuning/helpers/car-settings.ts";
import { createPage } from "#page.ts";

let personalStorage: PersonalStorage;

beforeEach(() => {
  localStorage.clear();
  // An empty IndexedDB of its own for each test.
  personalStorage = new PersonalStorage({ indexedDB: new IDBFactory(), IDBKeyRange });
});
afterEach(() => {
  // Vitest runs without globals: Testing Library does not clean up by itself.
  cleanup();
  personalStorage.close();
});

/** A browser whose storage is persistent from the start: no reminder for it. */
const persisted: Persistence = { state: async () => "persisted", request: async () => "persisted" };

async function renderPage(persistence: Persistence = persisted) {
  const { router, ...services } = createPage({
    history: createMemoryHistory({ initialEntries: ["/"] }),
    personalStorage,
    persistence,
  });
  render(
    <AppProviders {...services}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  await screen.findByText("Car 1 · red");
  return services;
}

describe("the settings page", () => {
  it("shows the 6 cars", async () => {
    await renderPage();

    for (const name of ["red", "green", "blue", "yellow", "orange", "white"]) {
      expect(screen.getByText(new RegExp(`· ${name}$`))).toBeTruthy();
    }
  });

  it("keeps a moved slider, and the curve becomes custom", async () => {
    const { tuning } = await renderPage();
    const sliders = document.querySelector(".card")?.querySelectorAll<HTMLInputElement>('input[type="range"]') ?? [];
    // Power, Brake, Pace car, Dead zone, Start, Max, Curve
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

    fireEvent.click(within(card).getByRole("button", { name: "Save the profile" }));
    fireEvent.change(within(card).getByLabelText("Name"), { target: { value: " Rain/night " } });
    fireEvent.click(within(card).getByRole("button", { name: "OK" }));

    expect(tuning.state.cars[0]?.preset).toBe("user:Rain/night");
    expect(JSON.parse(localStorage.getItem("arc-tuner/presets/v1") ?? "{}")["Rain/night"]).toMatchObject({ max: 100 });
    expect(within(card).getByRole("button", { name: "Remove “Rain/night”" })).toBeTruthy();
  });

  it("removes a profile once confirmed in the card", async () => {
    localStorage.setItem("arc-tuner/presets/v1", JSON.stringify({ Rain: presetProfile("soft") }));
    localStorage.setItem("arc-tuner/settings/v1", JSON.stringify({ cars: Array(6).fill({ preset: "user:Rain" }) }));
    const { tuning } = await renderPage();
    const card = document.querySelector(".card") as HTMLElement;

    fireEvent.click(await within(card).findByRole("button", { name: "Remove “Rain”" }));
    fireEvent.click(within(card).getByRole("button", { name: "Remove" }));

    expect(tuning.state.presets).toEqual({});
    expect(localStorage.getItem("arc-tuner/presets/v1")).toBe("{}");
    expect(tuning.state.cars[0]?.preset).toBe("custom");
  });

  it("imports a file merged: its profiles join the others, its cars replace the 6 cars", async () => {
    localStorage.setItem("arc-tuner/presets/v1", JSON.stringify({ Dry: presetProfile("punchy") }));
    const { tuning, log } = await renderPage();
    const cars = defaultCars().map((car) => ({ ...car, power: 40 }));

    await importFile(exportFile({ presets: { Rain: presetProfile("soft") }, cars }), "Merge");

    await waitFor(() => expect(Object.keys(tuning.state.presets).sort()).toEqual(["Dry", "Rain"]));
    expect(tuning.state.cars[0]?.power).toBe(40);
    expect(log.state[0]?.message).toBe("Import (merge): 1 profile(s), the settings of the 6 cars");
  });

  it("imports a file replacing: only its profiles and records stay", async () => {
    localStorage.setItem("arc-tuner/presets/v1", JSON.stringify({ Dry: presetProfile("punchy") }));
    await personalStorage.restore({ ...emptySnapshot(), trackPieces: [{ ref: "C8206", count: 4 }] }, "replace");
    const { tuning } = await renderPage();
    const records = { ...emptySnapshot(), trackPieces: [{ ref: "C8205", count: 8 }] };

    await importFile(exportFile({ presets: { Rain: presetProfile("soft") }, records }), "Replace");

    await waitFor(() => expect(Object.keys(tuning.state.presets)).toEqual(["Rain"]));
    expect((await personalStorage.snapshot()).trackPieces).toEqual([{ ref: "C8205", count: 8 }]);
  });

  it("imports a file of the first version, with no records", async () => {
    const { tuning } = await renderPage();
    const presets = { Rain: presetProfile("soft") };
    const first = JSON.stringify({ format: "arc-tuner", version: 1, presets, cars: null });

    await importFile(new File([first], "old.json"), "Merge");

    await waitFor(() => expect(Object.keys(tuning.state.presets)).toEqual(["Rain"]));
  });

  it("refuses a file of a newer version", async () => {
    const { log } = await renderPage();
    const input = document.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement;

    fireEvent.change(input, { target: { files: [new File(['{"format":"arc-tuner","version":99}'], "new.json")] } });

    await waitFor(() => expect(log.state[0]?.level).toBe("error"));
    expect(log.state[0]?.message).toMatch(/newer version/);
    expect(screen.queryByRole("group", { name: /^Import/ })).toBeNull();
  });

  it("exports everything, and keeps the date of the export", async () => {
    await personalStorage.restore({ ...emptySnapshot(), trackPieces: [{ ref: "C8205", count: 8 }] }, "replace");
    const { backup, tuning } = await renderPage();
    tuning.savePreset(1, "Rain");

    const file = await backup.createExport(new Date("2026-12-20T16:00:00.000Z"));
    const data = JSON.parse(await file.text());

    expect(file.name).toBe("arc-tuner-2026-12-20.json");
    expect(data).toMatchObject({ format: "arc-tuner", version: 2, trackPieces: [{ ref: "C8205", count: 8 }] });
    expect(Object.keys(data.presets)).toEqual(["Rain"]);
    expect(data.cars).toHaveLength(6);

    await backup.exported(new Date("2026-12-20T16:00:00.000Z"));
    expect(await personalStorage.lastExportAt()).toEqual(new Date("2026-12-20T16:00:00.000Z"));
  });

  it("reminds to export once there is data, and asks the browser to keep it", async () => {
    let requested = 0;
    const bestEffort: Persistence = {
      state: async () => "best-effort",
      request: async () => {
        requested++;
        return "best-effort";
      },
    };
    const { tuning } = await renderPage(bestEffort);
    expect(screen.queryByText(/only in this browser/)).toBeNull();

    tuning.savePreset(1, "Rain");

    expect(await screen.findByText(/may clear it \(never exported\)/)).toBeTruthy();
    await waitFor(() => expect(requested).toBe(1));

    fireEvent.click(screen.getByRole("button", { name: "Later" }));
    expect(screen.queryByText(/only in this browser/)).toBeNull();
  });
});

/** An export file of this page's version. */
function exportFile({
  presets = {},
  cars = null,
  records = emptySnapshot(),
}: {
  presets?: Parameters<typeof exportJson>[0]["presets"];
  cars?: Parameters<typeof exportJson>[0]["cars"];
  records?: StorageSnapshot;
}) {
  return new File([exportJson({ presets, cars, records }, "test")], "x.json");
}

/** Picks `file` in the Import button's input, then imports it the way `choice` says. */
async function importFile(file: File, choice: "Merge" | "Replace") {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [file] } });
  const group = await screen.findByRole("group", { name: `Import ${file.name}` });
  fireEvent.click(within(group).getByRole("button", { name: choice }));
}
