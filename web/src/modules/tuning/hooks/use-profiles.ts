import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useEventLog } from "#modules/common/hooks/use-event-log.ts";
import { profilesQuery, removeProfile, saveProfile } from "#modules/tuning/api/profiles.ts";
import { useTuning } from "#modules/tuning/hooks/use-tuning.ts";

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Keeps the store's profiles those of the server. The profiles this browser kept before the server did are sent to it,
 * those it has not; until they all are, they stay in the store beside the server's, so that no car loses its profile.
 * A send that fails is tried again when the server's profiles change, or on the next visit.
 */
export function useProfilesSync() {
  const tuning = useTuning();
  const log = useEventLog();
  const queryClient = useQueryClient();
  const { data, error } = useQuery(profilesQuery());
  const sending = useRef(false);

  useEffect(() => {
    if (error) log.add(`Profils enregistrés indisponibles : ${message(error)}`, "error");
  }, [error, log]);

  useEffect(() => {
    if (!data) return;
    const legacy = Object.entries(tuning.legacyPresets()).filter(([name]) => !Object.hasOwn(data, name));
    tuning.setPresets({ ...data, ...Object.fromEntries(legacy) });
    if (legacy.length === 0) return tuning.forgetLegacyPresets();
    if (sending.current) return;
    sending.current = true;
    void Promise.all(legacy.map(([name, profile]) => saveProfile(name, profile)))
      .then(
        () => {
          tuning.forgetLegacyPresets();
          log.add(`${legacy.length} profil(s) de ce navigateur envoyé(s) au serveur`, "ok");
          return queryClient.invalidateQueries({ queryKey: profilesQuery().queryKey });
        },
        (sent: unknown) => log.add(`Envoi des profils de ce navigateur impossible : ${message(sent)}`, "error"),
      )
      .finally(() => {
        sending.current = false;
      });
  }, [data, tuning, log, queryClient]);
}

/** Saves car `carId`'s curve on the server under `name`. */
export function useSaveProfile() {
  const tuning = useTuning();
  const log = useEventLog();
  const queryClient = useQueryClient();
  return useMutation({
    // The curve as it was sent: the car's may move before the server answers.
    mutationFn: async ({ carId, name }: { carId: number; name: string }) => {
      const profile = tuning.profileOf(carId);
      if (profile) await saveProfile(name, profile);
      return profile;
    },
    onSuccess: (profile, { carId, name }) => {
      tuning.savePreset(carId, name, profile);
      log.add(`Profil « ${name} » enregistré`, "ok");
      return queryClient.invalidateQueries({ queryKey: profilesQuery().queryKey });
    },
    onError: (error, { name }) => log.add(`Profil « ${name} » non enregistré : ${message(error)}`, "error"),
  });
}

/** Removes the profile `name` from the server. */
export function useRemoveProfile() {
  const tuning = useTuning();
  const log = useEventLog();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => removeProfile(name),
    onSuccess: (_, name) => {
      tuning.deletePreset(name);
      log.add(`Profil « ${name} » supprimé`);
      return queryClient.invalidateQueries({ queryKey: profilesQuery().queryKey });
    },
    onError: (error, name) => log.add(`Profil « ${name} » non supprimé : ${message(error)}`, "error"),
  });
}
