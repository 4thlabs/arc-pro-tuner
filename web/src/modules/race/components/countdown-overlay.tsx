import { useEffect, useState } from "react";
import { StartGantry } from "#modules/race/components/start-gantry.tsx";
import { goSound, lightSound } from "#modules/race/helpers/beep.ts";

const GO_MS = 1300;

type Lights = { lit: number; total: number };

type CountdownOverlayProps = {
  /** Lights on, or null when there is no countdown. */
  lights: Lights | null;
  /** How many times the lights went green: a new value shows GO. Lights that go out with no new value were cancelled. */
  greens: number;
  /** Called on "Annuler". */
  onCancel: () => void;
};

/**
 * The countdown over the whole screen: the gantry, a beep for each red light, then all green and "GO !" a moment.
 */
export function CountdownOverlay({ lights, greens, onCancel }: CountdownOverlayProps) {
  const [previous, setPrevious] = useState({ lights, greens });
  // The count of the countdown that led to GO: 5 pods at the start, 3 at a restart.
  const [go, setGo] = useState<number | null>(null);

  // Green is decided in the render where the lights go out, not in an effect after it: no frame without the gantry.
  if (lights !== previous.lights || greens !== previous.greens) {
    setPrevious({ lights, greens });
    if (greens !== previous.greens) setGo(previous.lights?.total ?? 5);
    else if (lights) setGo(null);
  }

  useEffect(() => {
    if (lights && lights.lit > 0) lightSound();
  }, [lights?.lit]);

  useEffect(() => {
    if (go === null) return;
    goSound();
    const id = setTimeout(() => setGo(null), GO_MS);
    return () => clearTimeout(id);
  }, [go]);

  if (!lights && go === null) return null;
  return (
    <div className={go !== null ? "countdown go" : "countdown"}>
      <StartGantry lit={lights?.lit ?? 0} total={lights?.total ?? go ?? 5} go={go !== null} big />
      {lights && (
        <button type="button" className="cancel" onClick={onCancel}>
          Annuler
        </button>
      )}
    </div>
  );
}
