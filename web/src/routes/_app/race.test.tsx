import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppProviders } from "#app-providers.tsx";
import { PersonalStorage } from "#libs/storage";
import { RACE_SETTING } from "#modules/race/api/race-controller.ts";
import { createPage } from "#page.ts";

let personalStorage: PersonalStorage;
const closing: { close(): void }[] = [];

beforeEach(() => {
  localStorage.clear();
  // An empty IndexedDB of its own for each test.
  personalStorage = new PersonalStorage({ indexedDB: new IDBFactory(), IDBKeyRange });
  closing.push(personalStorage);
});
afterEach(() => {
  cleanup();
  for (const opened of closing.splice(0)) opened.close();
});

async function renderRace() {
  const { router, ready, ...services } = createPage({
    history: createMemoryHistory({ initialEntries: ["/race"] }),
    personalStorage,
  });
  closing.push(services.tuning, services.race);
  await ready;
  render(
    <AppProviders {...services}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  await screen.findByText("Start");
  return services;
}

describe("the race page", () => {
  it("sets the race, and waits for the powerbase to start it", async () => {
    const { race } = await renderRace();

    fireEvent.click(screen.getByText("Time"));
    await screen.findByText("minutes");
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "8" } });
    fireEvent.click(screen.getByLabelText(/Car 3/));

    await waitFor(() => expect(race.state.setup).toMatchObject({ mode: "time", minutes: 8 }));
    await waitFor(() => expect(race.state.setup.cars[2]).toBe(true));
    expect((screen.getByText("Start") as HTMLButtonElement).disabled).toBe(true);
    expect(await personalStorage.setting(RACE_SETTING)).toMatchObject({ mode: "time", minutes: 8 });
  });

  it("starts with the race settings kept", async () => {
    await personalStorage.putSetting(RACE_SETTING, { mode: "time", minutes: 12 });

    const { race } = await renderRace();

    expect(race.state.config).toMatchObject({ mode: "time", minutes: 12 });
  });
});
