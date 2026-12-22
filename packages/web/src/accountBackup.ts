import { onlineManager, type QueryClient } from "@tanstack/react-query";
import type { StoredWorkout } from "@turbo/core";
import {
  type AccountPlan,
  fetchAccountPlans,
  PLANS_KEY,
  savePlanOptions,
} from "./accountPlans.js";
import { WORKOUTS_KEY, workoutsQuery } from "./accountWorkouts.js";

export interface AccountData {
  readonly workouts: readonly StoredWorkout[];
  readonly plans: readonly AccountPlan[];
}

export async function readAccountData(
  client: QueryClient,
  fetcher: typeof fetch,
  token: string,
): Promise<AccountData | null> {
  if (onlineManager.isOnline()) {
    try {
      const [workouts, plans] = await Promise.all([
        client.fetchQuery(workoutsQuery(fetcher, token)),
        client.fetchQuery({
          queryKey: PLANS_KEY,
          queryFn: () => fetchAccountPlans(fetcher, token),
        }),
      ]);
      return { workouts, plans };
    } catch {
      return cachedAccountData(client);
    }
  }
  return cachedAccountData(client);
}

function cachedAccountData(client: QueryClient): AccountData | null {
  const workouts = client.getQueryData<StoredWorkout[]>(WORKOUTS_KEY);
  const plans = client.getQueryData<AccountPlan[]>(PLANS_KEY);
  return workouts && plans ? { workouts, plans } : null;
}

export async function restoreAccountPlans(
  client: QueryClient,
  fetcher: typeof fetch,
  token: string,
  plans: readonly (Omit<AccountPlan, "load"> & {
    readonly load?: number | null;
  })[],
): Promise<boolean> {
  const saver = savePlanOptions(client, fetcher, token);
  let allSaved = true;
  for (const plan of plans) {
    try {
      await saver.mutationFn({
        kind: "put",
        plan: {
          date: plan.date,
          name: plan.name,
          text: plan.text,
          load: plan.load ?? null,
        },
      });
    } catch {
      allSaved = false;
    }
  }
  void client.invalidateQueries({ queryKey: PLANS_KEY });
  void client.invalidateQueries({ queryKey: ["calendar"] });
  return allSaved;
}
