import "./styles.css";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AppProviders } from "#app-providers.tsx";
import { createPage } from "#page.ts";

const root = document.getElementById("root");

if (!root) {
  throw new Error("index.html has no #root to render the page in");
}

const { router, ...services } = createPage();

createRoot(root).render(
  <StrictMode>
    <AppProviders {...services}>
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
);
