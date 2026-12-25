import {
  type QueryClient,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import type { LibraryStore, PlannedWorkout, StoredWorkout } from "@turbo/core";
import {
  type AccountPlan,
  fetchAccountPlans,
  PLANS_KEY,
  savePlanOptions,
} from "./accountPlans.js";
import {
  saveWorkoutOptions,
  WORKOUTS_KEY,
  workoutsQuery,
} from "./accountWorkouts.js";
import { riderKey } from "./riderSettingsKey.js";

export const DEVICE_RECORDS_COPIED_KEY = "turbo.deviceRecordsCopied";

export async function copyDeviceRecordsOnce(options: {
  client: QueryClient;
  fetcher: typeof fetch;
  token: string;
  workouts: readonly StoredWorkout[];
  plans: readonly PlannedWorkout[];
  storage: Pick<Storage, "getItem" | "setItem">;
  key: string;
  now?: () => number;
}): Promise<{ workouts: number; plans: number }> {
  const { client, fetcher, token, storage, key, now } = options;
  if (storage.getItem(key) === "1") return { workouts: 0, plans: 0 };
  const accountWorkouts = await client.fetchQuery({
    ...workoutsQuery(fetcher, token),
    staleTime: 0,
  });
  const accountPlans = await client.fetchQuery({
    queryKey: PLANS_KEY,
    staleTime: 0,
    queryFn: () => fetchAccountPlans(fetcher, token),
  });
  const heldIds = new Set(accountWorkouts.map((w) => w.id));
  const heldDates = new Set(accountPlans.map((p) => p.date));
  const sentWorkouts = options.workouts.filter((w) => !heldIds.has(w.id));
  const sentPlans: AccountPlan[] = options.plans
    .filter((p) => !heldDates.has(p.date))
    .map(({ date, name, text, load }) => ({ date, name, text, load }));
  const saveWorkout = saveWorkoutOptions(client, fetcher, token, now);
  const savePlan = savePlanOptions(client, fetcher, token, now);
  for (const { id, name, text } of sentWorkouts)
    await saveWorkout.mutationFn({ id, name, text });
  for (const plan of sentPlans)
    await savePlan.mutationFn({ kind: "put", plan });
  client.setQueryData(WORKOUTS_KEY, [
    ...accountWorkouts,
    ...sentWorkouts.map(({ id, name, text }) => ({ id, name, text })),
  ]);
  client.setQueryData(PLANS_KEY, [...accountPlans, ...sentPlans]);
  if (sentPlans.length > 0)
    void client.invalidateQueries({ queryKey: ["calendar"] });
  storage.setItem(key, "1");
  return { workouts: sentWorkouts.length, plans: sentPlans.length };
}

export function useCopyDeviceRecords(
  token: (() => Promise<string | null>) | null,
) {
  const client = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: async (
      store: Pick<LibraryStore, "listWorkouts" | "listPlans">,
    ) => {
      const t = await token?.();
      if (!t) throw new Error("Sign in required.");
      return copyDeviceRecordsOnce({
        client,
        fetcher: fetch,
        token: t,
        workouts: await store.listWorkouts(),
        plans: await store.listPlans(),
        storage: localStorage,
        key: riderKey(DEVICE_RECORDS_COPIED_KEY),
      });
    },
  });
}
