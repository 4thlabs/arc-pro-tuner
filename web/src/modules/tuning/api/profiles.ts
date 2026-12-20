import { queryOptions } from "@tanstack/react-query";
import { getProfilesListQueryKey, profilesList, profilesRemove, profilesSave } from "#libs/api";
import type { Profile, UserPresets } from "#modules/tuning/helpers/car-settings.ts";

// orval writes the name into the path as it is: a name with a `/` or a `?` would name another route.
const path = (name: string) => encodeURIComponent(name);

/** The profiles saved on the server. */
export const profilesQuery = () =>
  queryOptions({
    queryKey: getProfilesListQueryKey(),
    queryFn: ({ signal }) => profilesList({ signal }) as Promise<UserPresets>,
  });

export const saveProfile = (name: string, profile: Profile) => profilesSave(path(name), profile);

export const removeProfile = (name: string) => profilesRemove(path(name));
