import { Link, Outlet } from "@tanstack/react-router";
import { LogPanel } from "#modules/common/components/log-panel.tsx";
import { TraceBadge } from "#modules/debug/components/trace-badge.tsx";
import { ScreenOnBadge } from "#modules/screen/components/screen-on-badge.tsx";
import { ConnectionControls } from "#modules/track/components/connection-controls.tsx";
import { PowerButtons } from "#modules/track/components/power-buttons.tsx";
import { UnsupportedBanner } from "#modules/track/components/unsupported-banner.tsx";
import { ServerVersion } from "#routes/_app/-shell/server-version.tsx";

/** The header, the page, the journal. */
export function AppLayout() {
  return (
    <>
      <header>
        <h1>
          ARC Pro <span>Tuner</span>
        </h1>
        <nav>
          <Link to="/" activeOptions={{ exact: true }}>
            Profils
          </Link>
          <Link to="/course">Course</Link>
        </nav>
        <ConnectionControls />
        <ScreenOnBadge />
        <TraceBadge />
        <div className="spacer" />
        <PowerButtons />
      </header>
      <UnsupportedBanner />
      <Outlet />
      <LogPanel />
      <ServerVersion />
    </>
  );
}
