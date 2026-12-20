import { createFileRoute } from "@tanstack/react-router";
import { AppLayout } from "#routes/_app/-shell/app-layout.tsx";

/** The app's frame, around every page: the header with the connection and the power, and the journal. */
export const Route = createFileRoute("/_app")({
  component: AppLayout,
});
