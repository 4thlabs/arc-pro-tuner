import { useEffect, useRef, useState } from "react";
import { CountdownOverlay } from "#modules/race/components/countdown-overlay.tsx";
import { unlockAudio } from "#modules/race/helpers/beep.ts";

const LIGHT_MS = 1000;
const TOTAL = 5;

/** Runs the start lights alone, without a race nor a powerbase: to see them, and hear them. */
export function LightsTest() {
  const [lights, setLights] = useState<{ lit: number; total: number } | null>(null);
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
    const step = (lit: number) => {
      setLights({ lit, total: TOTAL });
      timer.current = setTimeout(
        () => {
          if (lit < TOTAL) return step(lit + 1);
          setLights(null);
          setGreens((count) => count + 1);
        },
        lit < TOTAL ? LIGHT_MS : 500 + Math.random() * 2000,
      );
    };
    setLights({ lit: 0, total: TOTAL });
    timer.current = setTimeout(() => step(1), LIGHT_MS);
  };

  return (
    <>
      <button type="button" onClick={run}>
        Tester les feux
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
