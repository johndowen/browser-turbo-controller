import { createContext, type ReactNode, useContext } from "react";
import {
  fetchPlanRest,
  KEEP_PLAN,
  PLAN_NOT_REMOVED,
  REMOVE_PLAN,
  removePlanRest,
} from "./accountPlans.js";
import type { ConfirmLabels } from "./confirm.js";

type Token = () => Promise<string | null>;

export interface RemovePlanDeps {
  readonly token: Token | null;
  readonly fetcher: typeof fetch;
  readonly ask: (message: string, labels: ConfirmLabels) => Promise<boolean>;
}

export type RemovePlanOutcome =
  | { readonly ok: true; readonly message: string }
  | { readonly ok: false; readonly cancelled: true }
  | {
      readonly ok: false;
      readonly cancelled: false;
      readonly message: string;
    };

const failed: RemovePlanOutcome = {
  ok: false,
  cancelled: false,
  message: PLAN_NOT_REMOVED,
};

export async function removeRestOfPlan(
  date: string,
  deps: RemovePlanDeps,
): Promise<RemovePlanOutcome> {
  try {
    const token = deps.token ? await deps.token() : null;
    if (!token) return failed;
    const { name, days } = await fetchPlanRest(deps.fetcher, token, date);
    const ok = await deps.ask(
      `Remove the rest of "${name}"? ${days} ${days === 1 ? "day" : "days"} will be removed. Days you've ridden, edited or moved stay.`,
      { confirm: REMOVE_PLAN, cancel: KEEP_PLAN },
    );
    if (!ok) return { ok: false, cancelled: true };
    await removePlanRest(deps.fetcher, token, date);
    return { ok: true, message: `Removed the rest of "${name}"` };
  } catch {
    return failed;
  }
}

const PlanTokenContext = createContext<Token | null>(null);

export const usePlanToken = (): Token | null => useContext(PlanTokenContext);

export function PlanTokenProvider({
  token,
  children,
}: {
  token: Token;
  children: ReactNode;
}) {
  return (
    <PlanTokenContext.Provider value={token}>
      {children}
    </PlanTokenContext.Provider>
  );
}
