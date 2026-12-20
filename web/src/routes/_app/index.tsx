import { createFileRoute } from "@tanstack/react-router";
import { CAR_COUNT } from "#libs/powerbase";
import { ClearLapsButton } from "#modules/track/components/clear-laps-button.tsx";
import { useTrack, useTrackState } from "#modules/track/hooks/use-track.ts";
import { CarCard } from "#modules/tuning/components/car-card.tsx";
import { TuningFileButtons } from "#modules/tuning/components/tuning-file-buttons.tsx";
import { useProfilesSync } from "#modules/tuning/hooks/use-profiles.ts";
import { useTuning } from "#modules/tuning/hooks/use-tuning.ts";

export const Route = createFileRoute("/_app/")({
  component: TuningPage,
});

const CAR_IDS = Array.from({ length: CAR_COUNT }, (_, i) => i + 1);

/** The settings of the 6 cars, with their controllers and laps live. */
function TuningPage() {
  const track = useTrack();
  const tuning = useTuning();
  const connected = useTrackState((state) => state.status === "connected");
  const live = useTrackState((state) => state.live);
  const laps = useTrackState((state) => state.laps);
  const pace = useTrackState((state) => state.pace);
  useProfilesSync();

  const sendProfile = (carId: number) => {
    const car = tuning.state.cars[carId - 1];
    return car ? track.sendProfile(carId, car.values) : Promise.resolve();
  };

  const sendAll = async () => {
    for (const carId of CAR_IDS) await sendProfile(carId);
  };

  return (
    <>
      <div className="toolbar">
        <button type="button" disabled={!connected} onClick={() => void sendAll()}>
          Envoyer les 6 profils
        </button>
        <ClearLapsButton />
        <TuningFileButtons />
      </div>
      <main className="cars">
        {CAR_IDS.map((carId) => (
          <CarCard
            key={carId}
            carId={carId}
            live={live[carId - 1] ?? null}
            laps={laps[carId - 1] ?? []}
            connected={connected}
            pace={pace[carId - 1] ?? false}
            onPaceChange={(on) => track.setPace(carId, on)}
            onSendProfile={() => void sendProfile(carId)}
          />
        ))}
      </main>
    </>
  );
}
