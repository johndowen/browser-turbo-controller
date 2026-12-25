import {
  type QueryClient,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import type { LibraryStore, Profile } from "@turbo/core";
import { refreshAnswers } from "./accountAnswers.js";
import {
  fetchAccountSettings,
  SETTINGS_KEY,
  type SettingSave,
  saveSettingOptions,
} from "./accountSettings.js";
import { riderKey } from "./riderSettingsKey.js";

export const PROFILE_COPIED_KEY = "turbo.profileCopied";

export function deviceProfileSettings(profile: Profile): SettingSave[] {
  const out: SettingSave[] = [];
  if (profile.ftp !== null && profile.ftp !== undefined)
    out.push({ key: "ftp", value: profile.ftp });
  if (profile.wPrime !== undefined)
    out.push({ key: "wPrime", value: profile.wPrime });
  if (profile.riderWeight !== undefined)
    out.push({ key: "riderWeight", value: profile.riderWeight });
  if (profile.thresholdHeartRate !== undefined)
    out.push({ key: "thresholdHeartRate", value: profile.thresholdHeartRate });
  if (profile.birthYear !== undefined)
    out.push({ key: "birthYear", value: profile.birthYear });
  if (profile.compareWith !== undefined)
    out.push({ key: "compareWith", value: profile.compareWith });
  if (profile.startingForm !== undefined) {
    const { fitness, fatigue, asOf } = profile.startingForm;
    out.push({ key: "startingForm", value: { fitness, fatigue, asOf } });
  }
  return out;
}

export async function copyDeviceProfileOnce(options: {
  client: QueryClient;
  fetcher: typeof fetch;
  token: string;
  profile: Profile;
  storage: Pick<Storage, "getItem" | "setItem">;
  key: string;
  now?: () => number;
}): Promise<number> {
  const { client, fetcher, token, profile, storage, key, now } = options;
  if (storage.getItem(key) === "1") return 0;
  const account = await client.fetchQuery({
    queryKey: SETTINGS_KEY,
    staleTime: 0,
    queryFn: () => fetchAccountSettings(fetcher, token),
  });
  const save = saveSettingOptions(client, fetcher, token, now);
  const sent: Record<string, unknown> = {};
  for (const change of deviceProfileSettings(profile)) {
    if (change.key in account) continue;
    await save.mutationFn(change);
    sent[change.key] = change.value;
  }
  client.setQueryData(SETTINGS_KEY, { ...account, ...sent });
  if ("startingForm" in sent) refreshAnswers(client);
  storage.setItem(key, "1");
  return Object.keys(sent).length;
}

export function useCopyDeviceProfile(
  token: (() => Promise<string | null>) | null,
) {
  const client = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: async (store: Pick<LibraryStore, "getProfile">) => {
      const t = await token?.();
      if (!t) throw new Error("Sign in required.");
      return copyDeviceProfileOnce({
        client,
        fetcher: fetch,
        token: t,
        profile: (await store.getProfile()) ?? { ftp: null },
        storage: localStorage,
        key: riderKey(PROFILE_COPIED_KEY),
      });
    },
  });
}
