import "./styles.css";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AppProviders } from "#app-providers.tsx";
import { createPage } from "#page.ts";
import { registerServiceWorker } from "#service-worker/register.ts";

/** How long the first render waits for the storage. */
const STORAGE_WAIT_MS = 2000;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const root = document.getElementById("root");

if (!root) {
  throw new Error("index.html has no #root to render the page in");
}

// Before the storage is read: the page's `load` may fire while it is, and the registration waits for it.
registerServiceWorker();
const { router, ready, ...services } = createPage();
// The settings show from the first render: what the storage keeps comes within a few ms. A storage that does not
// answer must not leave the page blank: it starts with the defaults, which change once it answers.
const answered = await Promise.race([ready.then(() => true), wait(STORAGE_WAIT_MS).then(() => false)]);
if (!answered) services.log.add("The browser's storage does not answer: the settings show once it does", "error");

createRoot(root).render(
  <StrictMode>
    <AppProviders {...services}>
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
);
