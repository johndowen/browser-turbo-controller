import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { SeasonPlan, SettingValues } from "@turbo/core";
import { useEffect, useRef } from "react";
import { fitnessQuery } from "./accountFitness.js";
import { seasonPlanAskDue } from "./accountSettings.js";
import { Button, Dialog } from "./components.js";
import { useBack } from "./confirm.js";
import { SeasonPlanSteps } from "./SeasonPlanSteps.js";
import { FOCUSABLE, trapTab } from "./welcomeFlow.js";

export function seasonPlanAskOpen(s: {
  account: SettingValues | undefined;
  signedIn: boolean;
  busy: boolean;
  answered: boolean;
}): boolean {
  return (
    s.signedIn &&
    !s.busy &&
    !s.answered &&
    s.account !== undefined &&
    seasonPlanAskDue(s.account)
  );
}

export function SeasonPlanAskHost({
  planToken,
  ...rest
}: {
  planToken: (() => Promise<string | null>) | null;
  onSave: (plan: SeasonPlan) => Promise<void>;
  onAsked: () => void;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const fitness = useQuery({
    ...fitnessQuery(
      queryClient,
      async () => (await planToken?.()) ?? null,
      fetch,
    ),
    enabled: planToken !== null,
  });
  if (fitness.isPending && planToken !== null) return null;
  return (
    <SeasonPlanAsk
      fitnessToday={fitness.data?.at(-1)?.fitness ?? null}
      {...rest}
    />
  );
}

export function SeasonPlanAsk({
  fitnessToday,
  onSave,
  onAsked,
  onDone,
}: {
  fitnessToday: number | null;
  onSave: (plan: SeasonPlan) => Promise<void>;
  onAsked: () => void;
  onDone: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef(
    typeof document === "undefined" ? null : document.activeElement,
  );
  useBack(onAsked);
  useEffect(() => {
    const before = opener.current;
    box.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, []);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab" || !box.current) return;
    const items = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const active = document.activeElement;
    const target = trapTab(
      items,
      active instanceof HTMLElement ? active : null,
      e.shiftKey,
    );
    if (target) {
      e.preventDefault();
      target.focus();
    }
  };
  return (
    <Dialog
      label="Your season"
      className="onboarding"
      boxRef={box}
      onBackdropClick={onAsked}
      onKeyDown={onKeyDown}
    >
      <div className="onboarding__bar">
        <Button onClick={onAsked}>Not now</Button>
      </div>
      <SeasonPlanSteps
        onSkip={onAsked}
        fitnessToday={fitnessToday}
        onSave={onSave}
        onDone={onDone}
      />
    </Dialog>
  );
}
