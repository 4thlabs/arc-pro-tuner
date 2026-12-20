import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppProviders } from "#app-providers.tsx";
import { createPage } from "#page.ts";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

async function renderRace() {
  const { router, ...services } = createPage({ history: createMemoryHistory({ initialEntries: ["/race"] }) });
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
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "8" } });
    fireEvent.click(screen.getByLabelText(/Car 3/));

    expect(race.state.config).toMatchObject({ mode: "time", minutes: 8 });
    expect(race.state.config.cars[2]).toBe(true);
    expect((screen.getByText("Start") as HTMLButtonElement).disabled).toBe(true);
  });
});
