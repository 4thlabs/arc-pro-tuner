import { Link, Outlet } from "@tanstack/react-router";
import { APP_VERSION } from "#app-version.ts";
import { BackupReminder } from "#modules/backup/components/backup-reminder.tsx";
import { LogPanel } from "#modules/common/components/log-panel.tsx";
import { TraceBadge } from "#modules/debug/components/trace-badge.tsx";
import { ScreenOnBadge } from "#modules/screen/components/screen-on-badge.tsx";
import { ConnectionControls } from "#modules/track/components/connection-controls.tsx";
import { PowerToggle } from "#modules/track/components/power-toggle.tsx";
import { UnsupportedBanner } from "#modules/track/components/unsupported-banner.tsx";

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
            Profiles
          </Link>
          <Link to="/race">Race</Link>
        </nav>
        <ConnectionControls />
        <ScreenOnBadge />
        <TraceBadge />
        <div className="spacer" />
        <PowerToggle />
      </header>
      <UnsupportedBanner />
      <BackupReminder />
      <Outlet />
      <LogPanel />
      <footer>v{APP_VERSION}</footer>
    </>
  );
}
