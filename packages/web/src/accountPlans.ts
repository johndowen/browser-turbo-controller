import {
  onlineManager,
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { readAnswer } from "./accountCache.js";
import { NEEDS_CONNECTION } from "./accountWorkouts.js";

const ENDPOINT = "/api/records-plans";
export const PLANS_KEY = ["plans"] as const;

export interface AccountPlan {
  readonly date: string;
  readonly name: string;
  readonly text: string;
  readonly load: number | null;
}

export type PlanChange =
  | { readonly kind: "put"; readonly plan: AccountPlan }
  | { readonly kind: "remove"; readonly date: string };

const isPlan = (r: unknown): r is AccountPlan =>
  typeof r === "object" &&
  r !== null &&
  "date" in r &&
  typeof r.date === "string" &&
  "name" in r &&
  typeof r.name === "string" &&
  "text" in r &&
  typeof r.text === "string";

export async function fetchAccountPlans(
  fetcher: typeof fetch,
  token: string,
): Promise<AccountPlan[]> {
  const response = await fetcher(ENDPOINT, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(`${ENDPOINT} ${response.status}`);
  const body: unknown = await response.json();
  const list =
    typeof body === "object" && body !== null && "plans" in body
      ? body.plans
      : null;
  return Array.isArray(list)
    ? list.filter(isPlan).map((p) => ({
        date: p.date,
        name: p.name,
        text: p.text,
        load: typeof p.load === "number" ? p.load : null,
      }))
    : [];
}

export async function cachedPlans(
  dbName: string,
): Promise<readonly AccountPlan[]> {
  const found = await readAnswer(dbName, PLANS_KEY);
  return Array.isArray(found) ? found.filter(isPlan) : [];
}

/** Today's Plan from a list of Plans (the pre-ride screen reads the cache). */
export const planForDay = (
  plans: readonly AccountPlan[],
  day: string,
): AccountPlan | null => plans.find((p) => p.date === day) ?? null;

export function savePlanOptions(
  client: QueryClient,
  fetcher: typeof fetch,
  token: string,
  now: () => number = Date.now,
) {
  const invalidate = () => {
    void client.invalidateQueries({ queryKey: PLANS_KEY });
    return client.invalidateQueries({ queryKey: ["calendar"] });
  };
  return {
    networkMode: "always" as const,
    mutationFn: async (change: PlanChange): Promise<void> => {
      if (!onlineManager.isOnline()) throw new Error(NEEDS_CONNECTION);
      const auth = { Authorization: `Bearer ${token}` };
      const response =
        change.kind === "put"
          ? await fetcher(ENDPOINT, {
              method: "PUT",
              headers: { ...auth, "Content-Type": "application/json" },
              body: JSON.stringify({ ...change.plan, at: now() }),
            })
          : await fetcher(`${ENDPOINT}?id=${change.date}`, {
              method: "DELETE",
              headers: auth,
            });
      if (!response.ok) throw new Error(`${ENDPOINT} ${response.status}`);
    },
    onSuccess: invalidate,
  };
}

export function useAccountPlans(
  token: (() => Promise<string | null>) | null,
): readonly AccountPlan[] | undefined {
  return useQuery({
    queryKey: PLANS_KEY,
    enabled: token !== null,
    queryFn: async () => {
      const t = await token?.();
      if (!t) throw new Error("Sign in required.");
      return fetchAccountPlans(fetch, t);
    },
  }).data;
}

export function useSavePlan(token: (() => Promise<string | null>) | null) {
  const client = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: async (change: PlanChange): Promise<void> => {
      const t = await token?.();
      if (!t) throw new Error("Sign in required.");
      await savePlanOptions(client, fetch, t).mutationFn(change);
    },
    onSuccess: () => client.invalidateQueries({ queryKey: PLANS_KEY }),
  });
}
