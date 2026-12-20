import { useEffect, useRef, useState } from "react";
import type { Lights } from "#modules/race/api/race-controller.ts";
import { CountdownOverlay } from "#modules/race/components/countdown-overlay.tsx";
import { unlockAudio } from "#modules/race/helpers/beep.ts";
import { planLights } from "#modules/race/helpers/lights-plan.ts";

const LIGHT_MS = 1000;
const TOTAL = 5;

/** Runs the start lights alone, without a race nor a powerbase: to see them, and hear them. */
export function LightsTest() {
  const [lights, setLights] = useState<Lights | null>(null);
  const [greens, setGreens] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  useEffect(() => stop, []);

  const run = () => {
    unlockAudio();
    stop();
    const plan = planLights(performance.now() + LIGHT_MS, TOTAL, LIGHT_MS, 500 + Math.random() * 2000);
    const wait = (lit: number) => {
      timer.current = setTimeout(
        () => {
          if (lit === TOTAL) {
            setLights(null);
            setGreens((count) => count + 1);
            return;
          }
          setLights({ lit: lit + 1, total: TOTAL, plan });
          wait(lit + 1);
        },
        Math.max(0, (plan[lit] ?? 0) - performance.now()),
      );
    };
    setLights({ lit: 0, total: TOTAL, plan });
    wait(0);
  };

  return (
    <>
      <button type="button" onClick={run}>
        Test the lights
      </button>
      <CountdownOverlay
        lights={lights}
        greens={greens}
        onCancel={() => {
          stop();
          setLights(null);
        }}
      />
    </>
  );
}
