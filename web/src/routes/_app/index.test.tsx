import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppProviders } from "#app-providers.tsx";
import { type Persistence, PersonalStorage } from "#libs/storage";
import { type ExportData, exportJson } from "#modules/backup/helpers/export-file.ts";
import { CARS_SETTING, type TuningStore } from "#modules/tuning/api/tuning-store.ts";
import {
  defaultCars,
  presetProfile,
  profileRecords,
  type UserPresets,
} from "#modules/tuning/helpers/car-settings.ts";
import { createPage } from "#page.ts";

let personalStorage: PersonalStorage;
let tuningStore: TuningStore | null = null;

beforeEach(() => {
  localStorage.clear();
  // An empty IndexedDB of its own for each test.
  personalStorage = new PersonalStorage({ indexedDB: new IDBFactory(), IDBKeyRange });
});
afterEach(() => {
  // Vitest runs without globals: Testing Library does not clean up by itself.
  cleanup();
  tuningStore?.close();
  personalStorage.close();
});

/** A browser whose storage is persistent from the start. */
const persisted: Persistence = { state: async () => "persisted", request: async () => "persisted" };

async function renderPage(persistence: Persistence = persisted) {
  const { router, ...services } = await createPage({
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
  tuningStore = services.tuning;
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
    await waitFor(async () => {
      const kept = (await personalStorage.setting(CARS_SETTING)) as unknown[]; // the cars this page wrote
      expect(kept[0]).toMatchObject({ max: 60 });
    });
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
    await waitFor(async () => {
      expect(await personalStorage.profiles()).toMatchObject([{ name: "Rain/night", max: 100 }]);
    });
    expect(within(card).getByRole("button", { name: "Remove “Rain/night”" })).toBeTruthy();
  });

  it("removes a profile once confirmed in the card", async () => {
    await keepProfiles({ Rain: presetProfile("soft") });
    await personalStorage.putSetting(CARS_SETTING, Array(6).fill({ preset: "user:Rain" }));
    const { tuning } = await renderPage();
    const card = document.querySelector(".card") as HTMLElement;

    fireEvent.click(await within(card).findByRole("button", { name: "Remove “Rain”" }));
    fireEvent.click(within(card).getByRole("button", { name: "Remove" }));

    expect(tuning.state.presets).toEqual({});
    await waitFor(async () => expect(await personalStorage.profiles()).toEqual([]));
    expect(tuning.state.cars[0]?.preset).toBe("custom");
  });

  it("imports a file merged: its profiles join the others, its cars replace the 6 cars", async () => {
    await keepProfiles({ Dry: presetProfile("punchy") });
    const { tuning, log } = await renderPage();
    const cars = defaultCars().map((car) => ({ ...car, power: 40 }));

    await importFile(exportFile({ presets: { Rain: presetProfile("soft") }, cars }), "Merge");

    // The message comes once the import is written and the page took it: the profiles may show before the cars.
    await waitFor(() => expect(log.state[0]?.message).toBe("Import (merge): 1 profile(s), the settings of the 6 cars"));
    expect(Object.keys(tuning.state.presets).sort()).toEqual(["Dry", "Rain"]);
    expect(tuning.state.cars[0]?.power).toBe(40);
  });

  it("imports a file replacing: only its profiles and records stay", async () => {
    await keepProfiles({ Dry: presetProfile("punchy") });
    await personalStorage.restore({ trackPieces: [{ ref: "C8206", count: 4 }] }, "merge");
    const { tuning } = await renderPage();
    const records = { collection: [], trackPieces: [{ ref: "C8205", count: 8 }], layouts: [] };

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
    await personalStorage.restore({ trackPieces: [{ ref: "C8205", count: 8 }] }, "merge");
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

  it("asks the browser to keep the data once there is some", async () => {
    let requested = 0;
    const bestEffort: Persistence = {
      state: async () => "best-effort",
      request: async () => {
        requested++;
        return "best-effort";
      },
    };
    const { tuning } = await renderPage(bestEffort);
    expect(requested).toBe(0);

    tuning.savePreset(1, "Rain");

    await waitFor(() => expect(requested).toBe(1));
  });
});

/** An export file of this page's version. */
function exportFile(data: Partial<ExportData>) {
  const whole: ExportData = { presets: {}, cars: null, race: undefined, records: null, ...data };
  return new File([exportJson(whole, "test")], "x.json");
}

/** Profiles kept in the storage before the page starts, as a previous visit would have saved them. */
async function keepProfiles(presets: UserPresets) {
  await personalStorage.restore({ profiles: profileRecords(presets) }, "merge");
}

/** Picks `file` in the Import button's input, then imports it the way `choice` says. */
async function importFile(file: File, choice: "Merge" | "Replace") {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [file] } });
  const group = await screen.findByRole("group", { name: `Import ${file.name}` });
  fireEvent.click(within(group).getByRole("button", { name: choice }));
}
