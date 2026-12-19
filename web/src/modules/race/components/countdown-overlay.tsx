import { useEffect, useState } from "react";
import type { Lights } from "#modules/race/api/race-controller.ts";
import { StartGantry } from "#modules/race/components/start-gantry.tsx";
import { countdownSounds } from "#modules/race/helpers/beep.ts";
import type { LightsPlan } from "#modules/race/helpers/lights-plan.ts";

const GO_MS = 1300;

type CountdownOverlayProps = {
  /** Lights on, or null when there is no countdown. */
  lights: Lights | null;
  /** How many times the lights went green: a new value shows GO. Lights that go out with no new value were cancelled. */
  greens: number;
  /** Called on "Annuler". */
  onCancel: () => void;
};

/**
 * The countdown over the whole screen: the gantry, a beep for each red light, then all green and "GO !" a moment. The
 * sounds are set ahead from the lights' plan, so that they are heard with the lights and not after them.
 */
export function CountdownOverlay({ lights, greens, onCancel }: CountdownOverlayProps) {
  const [previous, setPrevious] = useState({ lights, greens });
  // The count of the countdown that led to GO: 5 pods at the start, 3 at a restart.
  const [go, setGo] = useState<number | null>(null);
  // The plan whose sounds play: kept at green, so that its chord rings on; dropped on a cancel, which silences it.
  const [sounding, setSounding] = useState<LightsPlan | null>(lights?.plan ?? null);

  // Green is decided in the render where the lights go out, not in an effect after it: no frame without the gantry.
  if (lights !== previous.lights || greens !== previous.greens) {
    setPrevious({ lights, greens });
    if (greens !== previous.greens) setGo(previous.lights?.total ?? 5);
    else if (lights) setGo(null);
    if (lights && lights.plan !== sounding) setSounding(lights.plan);
    else if (!lights && greens === previous.greens) setSounding(null);
  }

  useEffect(() => (sounding ? countdownSounds(sounding) : undefined), [sounding]);

  useEffect(() => {
    if (go === null) return;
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
