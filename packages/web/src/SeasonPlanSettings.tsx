import type { SeasonPlan } from "@turbo/core";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import { Button } from "./components.js";
import type { AccountRider } from "./RiderForm.js";
import { SeasonGoalList } from "./SeasonGoalList.js";
import { SeasonPhaseLine } from "./SeasonPhaseLine.js";
import { SeasonPlanSteps } from "./SeasonPlanSteps.js";

export function seasonPlanSave(
  account: AccountRider | undefined,
): ((plan: SeasonPlan | null) => Promise<void>) | undefined {
  const save = account?.onSaveAsync;
  if (!save) return undefined;
  return (plan) => save("seasonPlan", plan);
}

export function peakOfferAgain(
  account: AccountRider | undefined,
): (() => Promise<void>) | undefined {
  const save = account?.onSaveAsync;
  if (!save) return undefined;
  return () => save("peakOfferDeclined", false);
}

export function SeasonPlanSettings({
  plan,
  today,
  onSave,
  fitnessToday = null,
  start,
  offerDeclined = false,
  onOfferAgain,
}: {
  plan: SeasonPlan | null;
  today: string;
  onSave?: ((plan: SeasonPlan | null) => Promise<void>) | undefined;
  fitnessToday?: number | null;
  start?: ComponentProps<typeof SeasonPlanSteps>["start"];
  offerDeclined?: boolean;
  onOfferAgain?: (() => Promise<void>) | undefined;
}) {
  const peakName = plan?.goals.find(
    (g) => g.kind === "peak" && g.targetFitness !== undefined,
  )?.name;
  const [editing, setEditing] = useState<false | "steps" | "hold" | "clear">(
    start && plan === null ? "steps" : false,
  );
  if (editing === "steps" && onSave)
    return (
      <SeasonPlanSteps
        {...(start ? { start } : {})}
        fitnessToday={fitnessToday}
        onSave={onSave}
        onSkip={() => setEditing(false)}
        onDone={() => setEditing(false)}
      />
    );
  if (editing === "hold" && plan && onSave)
    return (
      <HoldEditor
        plan={plan}
        onSave={onSave}
        onDone={() => setEditing(false)}
      />
    );
  return (
    <div className="season-settings form-stack">
      {plan ? (
        <SeasonPhaseLine plan={plan} today={today} />
      ) : (
        <p className="season-phase">No season plan yet.</p>
      )}
      {plan ? (
        <p className="season-hold">
          Fitness to keep: {plan.holdFitness ?? "none"}{" "}
          {onSave ? (
            <Button
              compact
              aria-label="Change the Fitness to keep"
              onClick={() => setEditing("hold")}
            >
              Change
            </Button>
          ) : null}
        </p>
      ) : null}
      {offerDeclined && peakName !== undefined ? (
        <p className="season-offer">
          The Calendar no longer offers the rides for {peakName}.{" "}
          <Button
            compact
            onClick={() => void onOfferAgain?.().catch(() => undefined)}
          >
            Offer them again
          </Button>
        </p>
      ) : null}
      {plan ? <SeasonGoalList plan={plan} onSave={onSave} /> : null}
      {onSave && !plan ? (
        <div className="form-actions">
          <Button onClick={() => setEditing("steps")}>Plan your season</Button>
        </div>
      ) : null}
      {onSave && plan ? <ClearSeason onSave={onSave} /> : null}
    </div>
  );
}

function ClearSeason({
  onSave,
}: {
  onSave: (plan: SeasonPlan | null) => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const yes = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (asking) yes.current?.focus();
  }, [asking]);
  if (!asking)
    return (
      <div className="form-actions">
        <Button onClick={() => setAsking(true)}>Clear season</Button>
      </div>
    );
  return (
    <>
      <p>Clear every race, season and base and the Fitness to keep?</p>
      <div className="form-actions">
        <Button
          variant="danger"
          ref={yes}
          disabled={busy}
          aria-busy={busy}
          onClick={async () => {
            setBusy(true);
            setFailed(false);
            try {
              await onSave(null);
            } catch {
              setFailed(true);
            } finally {
              setBusy(false);
            }
          }}
        >
          Yes, clear
        </Button>
        <Button disabled={busy} onClick={() => setAsking(false)}>
          Cancel
        </Button>
      </div>
      {failed ? (
        <p role="alert">Your answer did not reach the account. Try again.</p>
      ) : null}
    </>
  );
}

function parseHold(text: string): number | null | undefined {
  const t = text.trim();
  if (t === "") return null;
  const n = Number(t);
  if (/^\d+$/.test(t) && n >= 1 && n <= 200) return n;
  return undefined;
}

function HoldEditor({
  plan,
  onSave,
  onDone,
}: {
  plan: SeasonPlan;
  onSave: (plan: SeasonPlan | null) => Promise<void>;
  onDone: () => void;
}) {
  const [text, setText] = useState(
    plan.holdFitness == null ? "" : String(plan.holdFitness),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const alertRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  useEffect(() => {
    if (error) alertRef.current?.focus();
  }, [error]);
  return (
    <form
      className="season-goal-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const hold = parseHold(text);
        if (hold === undefined || (hold === null && plan.goals.length === 0)) {
          setError(
            "Check the Fitness: a number from 1 to 200, or leave empty.",
          );
          return;
        }
        setError(null);
        setBusy(true);
        try {
          await onSave({ holdFitness: hold, goals: plan.goals });
          onDone();
        } catch {
          setError("Your answer did not reach the account. Try again.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="field__label">
        Fitness to keep all year
        <input
          className="field__control"
          ref={input}
          name="holdFitness"
          inputMode="numeric"
          autoComplete="off"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      {error ? (
        <p
          role="alert"
          className="msg--error field__message"
          ref={alertRef}
          tabIndex={-1}
        >
          {error}
        </p>
      ) : null}
      <div className="form-actions">
        <Button type="submit" variant="primary" disabled={busy}>
          Save
        </Button>
        <Button disabled={busy} onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
