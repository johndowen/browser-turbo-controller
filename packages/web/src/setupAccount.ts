import {
  onlineManager,
  QueryClient,
  QueryClientContext,
  useMutation,
} from "@tanstack/react-query";
import { type RiderEntry, validateRider } from "@turbo/core";
import { useContext, useEffect, useState } from "react";
import { type SettingSave, saveSettingOptions } from "./accountSettings.js";
import { accountEnabled, loadAuth } from "./auth.js";

const unprovided = new QueryClient();

type Token = () => Promise<string | null>;

export function setupChanges(
  entry: RiderEntry,
  baseline: Required<RiderEntry>,
  today: string,
): SettingSave[] {
  const changes: SettingSave[] = [];
  const single = (
    field: "ftp" | "weight" | "thresholdHeartRate",
    key: "ftp" | "riderWeight" | "thresholdHeartRate",
  ) => {
    if (!entry[field]?.trim() || entry[field] === baseline[field]) return;
    const r = validateRider({ [field]: entry[field] }, today);
    const value = r.ok ? r.values[field] : undefined;
    if (typeof value === "number") changes.push({ key, value });
  };
  single("ftp", "ftp");
  single("weight", "riderWeight");
  single("thresholdHeartRate", "thresholdHeartRate");
  const form = ["startingFitness", "startingFatigue", "startingAsOf"] as const;
  if (
    entry.startingFitness?.trim() &&
    entry.startingFatigue?.trim() &&
    form.some((k) => entry[k] !== baseline[k])
  ) {
    const r = validateRider(
      {
        startingFitness: entry.startingFitness,
        startingFatigue: entry.startingFatigue,
        startingAsOf: entry.startingAsOf ?? "",
      },
      today,
    );
    if (r.ok && r.values.startingForm)
      changes.push({ key: "startingForm", value: r.values.startingForm });
  }
  return changes;
}

export function useSetupAccountSaveIfProvided(
  loadAccount?: () => Promise<{
    user(): unknown;
    token(): Promise<string | null>;
  }>,
) {
  const [token, setToken] = useState<Token | null>(null);
  const [unreachable, setUnreachable] = useState(false);
  useEffect(() => {
    if (!loadAccount && !accountEnabled()) return;
    let live = true;
    void (loadAccount ?? loadAuth)()
      .then((a) => {
        if (live && a.user() !== null) setToken(() => () => a.token());
      })
      .catch(() => live && setUnreachable(true));
    return () => {
      live = false;
    };
  }, [loadAccount]);
  const client = useContext(QueryClientContext) ?? unprovided;
  const save = useMutation(
    {
      networkMode: "always",
      mutationFn: async (change: SettingSave): Promise<void> => {
        const t = await token?.();
        if (!t) throw new Error("Sign in required.");
        await saveSettingOptions(client, fetch, t).mutationFn(change);
      },
      onSuccess: (data: unknown, change: SettingSave) =>
        saveSettingOptions(client, fetch, "").onSuccess(data, change),
    },
    client,
  );
  return async (changes: readonly SettingSave[]): Promise<boolean> => {
    if (changes.length === 0) return true;
    if (token === null) return !unreachable;
    if (!onlineManager.isOnline()) return false;
    try {
      for (const change of changes) await save.mutateAsync(change);
      return true;
    } catch {
      return false;
    }
  };
}
