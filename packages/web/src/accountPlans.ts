import {
  onlineManager,
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  byPlanDate,
  estimatePlanLoad,
  findStarterWorkout,
  type Library,
  OCCUPIED_PLAN_DATE,
  type PlanResult,
  planRefused,
} from "@turbo/core";
import { useMemo } from "react";
import { readAnswer } from "./accountCache.js";
import { riderSettings } from "./accountSettings.js";
import { NEEDS_CONNECTION } from "./accountWorkouts.js";
import { dayLabel } from "./format.js";

const ENDPOINT = "/api/records-plans";
export const REMOVE_PLAN = "Remove plan";
export const KEEP_PLAN = "Keep plan";
export const PLAN_NOT_SAVED = "Could not save the Planned Workout.";
export const PLAN_NOT_REMOVED =
  "Could not remove the plan. Nothing was removed.";
export const PLANS_KEY = ["plans"] as const;

export interface AccountPlan {
  readonly date: string;
  readonly name: string;
  readonly text: string;
  readonly load: number | null;
  readonly createdWith?: string | null;
  readonly planName?: string | null;
}

export type PlanChange =
  | {
      readonly kind: "put";
      readonly plan: AccountPlan;
      readonly moving?: true;
    }
  | {
      readonly kind: "remove";
      readonly date: string;
      readonly moved?: AccountPlan;
    };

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
        createdWith:
          "createdWith" in p && typeof p.createdWith === "string"
            ? p.createdWith
            : null,
        planName:
          "planName" in p && typeof p.planName === "string" ? p.planName : null,
      }))
    : [];
}

const asRecord = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null
    ? Object.fromEntries(Object.entries(v))
    : {};

export async function fetchPlanRest(
  fetcher: typeof fetch,
  token: string,
  date: string,
): Promise<{ name: string; days: number }> {
  try {
    const response = await fetcher(`${ENDPOINT}?plan=${date}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new Error("refused");
    const { name, days } = asRecord(asRecord(await response.json()).plan);
    if (typeof name !== "string" || typeof days !== "number")
      throw new Error("bad answer");
    return { name, days };
  } catch {
    throw new Error(PLAN_NOT_REMOVED);
  }
}

export async function removePlanRest(
  fetcher: typeof fetch,
  token: string,
  date: string,
): Promise<number> {
  try {
    const response = await fetcher(`${ENDPOINT}?plan=${date}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new Error("refused");
    const { removed } = asRecord(await response.json());
    if (typeof removed !== "number") throw new Error("bad answer");
    return removed;
  } catch {
    throw new Error(PLAN_NOT_REMOVED);
  }
}

export async function cachedPlans(
  dbName: string,
): Promise<readonly AccountPlan[]> {
  const found = await readAnswer(dbName, PLANS_KEY);
  return Array.isArray(found) ? found.filter(isPlan) : [];
}

export const planForDay = (
  plans: readonly AccountPlan[],
  day: string,
): AccountPlan | null => plans.find((p) => p.date === day) ?? null;

export function accountPlanLibrary(
  library: Library,
  accountPlans: readonly AccountPlan[],
  save: (change: PlanChange) => Promise<void>,
): Library {
  const rider = riderSettings(library, {});
  const atCurrentFtp = (p: AccountPlan): AccountPlan => {
    if (rider.ftp === null) return p;
    const load = estimatePlanLoad(p.text, rider.ftp, rider.thresholdHeartRate);
    return { ...p, load: load ?? p.load };
  };
  const plans = accountPlans.map(atCurrentFtp).sort(byPlanDate);
  const attempt = async (
    change: PlanChange,
    plan: AccountPlan,
  ): Promise<PlanResult> =>
    save(change).then(
      () => ({ ok: true as const, plan }),
      (e: unknown) =>
        planRefused(e instanceof Error ? e.message : NEEDS_CONNECTION),
    );
  const put = (
    date: string,
    name: string,
    text: string,
    replace: boolean | undefined,
  ): Promise<PlanResult> => {
    if (plans.some((p) => p.date === date) && !replace)
      return Promise.resolve(planRefused(OCCUPIED_PLAN_DATE, true));
    const plan = {
      date,
      name: name.trim(),
      text,
      load: estimatePlanLoad(text, rider.ftp, rider.thresholdHeartRate),
    };
    return attempt({ kind: "put", plan }, plan);
  };
  const overrides = {
    plans,
    planWorkout: (
      date: string,
      name: string,
      text: string,
      options: { readonly replace?: boolean } = {},
    ) => put(date, name, text, options.replace),
    planStarterWorkout: (
      date: string,
      starterId: string,
      options: { readonly replace?: boolean } = {},
    ) => {
      const starter = findStarterWorkout(starterId);
      return starter
        ? put(date, starter.name, starter.text, options.replace)
        : Promise.resolve(planRefused("That Starter Workout does not exist"));
    },
    movePlan: async (
      from: string,
      to: string,
      options: { readonly replace?: boolean } = {},
    ): Promise<PlanResult> => {
      const plan = plans.find((p) => p.date === from);
      if (!plan) return planRefused("There is no Planned Workout on that day");
      if (from === to) return { ok: true, plan };
      if (plans.some((p) => p.date === to) && !options.replace)
        return planRefused(OCCUPIED_PLAN_DATE, true);
      const moved = { ...plan, date: to };
      const result = await attempt(
        { kind: "put", plan: moved, moving: true },
        moved,
      );
      if (!result.ok) return result;
      return save({ kind: "remove", date: from, moved }).then(
        () => result,
        () =>
          planRefused(
            `Moved, but ${dayLabel(from)} could not be cleared. Remove it from that day.`,
          ),
      );
    },
    removePlan: (date: string) => save({ kind: "remove", date }),
  };
  const isOverride = (key: string | symbol): key is keyof typeof overrides =>
    typeof key === "string" && Object.hasOwn(overrides, key);
  return new Proxy(library, {
    get: (target, key) =>
      isOverride(key) ? overrides[key] : Reflect.get(target, key, target),
  });
}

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
      const send = async (request: () => Promise<Response>): Promise<void> => {
        let response: Response;
        try {
          response = await request();
        } catch {
          throw new Error(PLAN_NOT_SAVED);
        }
        if (response.ok) return;
        if (response.status < 500 && response.status !== 429) {
          const body: unknown = await response.json().catch(() => null);
          throw new Error(
            typeof body === "object" &&
              body !== null &&
              "error" in body &&
              typeof body.error === "string"
              ? body.error
              : PLAN_NOT_SAVED,
          );
        }
        throw new Error(PLAN_NOT_SAVED);
      };
      if (change.kind === "put") {
        const { plan } = change;
        return send(() =>
          fetcher(ENDPOINT, {
            method: "PUT",
            headers: { ...auth, "Content-Type": "application/json" },
            body: JSON.stringify({ ...plan, at: now() }),
          }),
        );
      }
      return send(() =>
        fetcher(`${ENDPOINT}?id=${change.date}`, {
          method: "DELETE",
          headers: auth,
        }),
      );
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
    onSuccess: async (_data, change) => {
      if (change.kind === "put" && change.moving) return;
      void client.invalidateQueries({ queryKey: ["calendar"] });
      await client.invalidateQueries({ queryKey: PLANS_KEY });
    },
    onError: (_e: Error, change: PlanChange) => {
      if (change.kind !== "remove" || !change.moved) return;
      const { date, moved } = change;
      client.setQueryData<AccountPlan[]>(PLANS_KEY, (old) => [
        ...(old ?? []).filter((p) => p.date !== date && p.date !== moved.date),
        moved,
      ]);
    },
  });
}

const PLANS_LOADING = "Loading your Planned Workouts…";
const PLANS_OFFLINE = "Your Planned Workouts show once you are online.";
const PLANS_NOT_LOADED =
  "Your Planned Workouts have not loaded yet, so nothing was planned.";

export function useAccountPlanLibrary(
  library: Library,
  token: (() => Promise<string | null>) | null,
  online: boolean,
): { library: Library; note: string | null } {
  const accountPlans = useAccountPlans(token);
  const savePlan = useSavePlan(token);
  const save = savePlan.mutateAsync;
  return useMemo(() => {
    if (!token) return { library, note: null };
    if (accountPlans)
      return {
        library: accountPlanLibrary(library, accountPlans, (c) => save(c)),
        note: null,
      };
    return {
      library: accountPlanLibrary(library, [], () =>
        Promise.reject(new Error(PLANS_NOT_LOADED)),
      ),
      note: online ? PLANS_LOADING : PLANS_OFFLINE,
    };
  }, [token, accountPlans, library, save, online]);
}
