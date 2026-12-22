import {
  type FitnessDay,
  fitnessStart,
  type Library,
  localDay,
  type PowerAdvice,
  powerAdvice,
  RECOVERY_FIRST,
  type RideBests,
  type RideSummary,
  type SettingValues,
  STARTER_WORKOUTS,
  type StartingForm,
  type StoredWorkout,
  storedRideBests,
  TEST_FTP,
  TEST_SHORT,
  trainingCalendar,
  WEIGHT_PROMPT,
} from "@turbo/core";
import { useEffect, useMemo, useState } from "react";
import { riderSettings } from "./accountSettings.js";
import { mergeWorkouts } from "./accountWorkouts.js";
import type { WaitingRides } from "./waitingRides.js";
import "./weakestArea.css";

export type OpenWorkout = (source: "starter" | "saved", id: string) => void;

export function weaknessAdvice(input: {
  library: Library;
  account: SettingValues | undefined;
  bests: readonly RideBests[];
  rides: readonly RideSummary[];
  own: readonly StoredWorkout[];
  form: number | null;
  now?: number;
}): PowerAdvice {
  const rider = riderSettings(input.library, input.account ?? {});
  return powerAdvice({
    now: input.now ?? Date.now(),
    weightKg: rider.weightKg,
    birthYear: rider.birthYear,
    compareWith: rider.compareWith,
    bests: input.bests,
    rides: input.rides,
    own: input.own,
    ftp: rider.ftp,
    thresholdHeartRate: rider.thresholdHeartRate,
    form: input.form,
  });
}

const testId = (name: string) =>
  STARTER_WORKOUTS.find((w) => w.name === name)?.id ?? "";

function Suggestions({
  advice,
  onOpen,
}: {
  advice: PowerAdvice;
  onOpen: OpenWorkout;
}) {
  if (advice.suggestions.length === 0) return null;
  return (
    <ul className="weakest-list">
      {advice.suggestions.map((s) => (
        <li key={s.key}>
          <button
            type="button"
            className="weakest-item"
            onClick={() => onOpen(s.source, s.id)}
          >
            <strong>{s.name}</strong>
            <span className="weakest-why">{s.why}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function WeakestAreaRow({
  advice,
  onOpen,
}: {
  advice: PowerAdvice | null;
  onOpen: OpenWorkout;
}) {
  if (!advice || advice.suggestions.length === 0) return null;
  return (
    <section className="weakest" aria-label="For your weakest area">
      <h3>For your weakest area</h3>
      <Suggestions advice={advice} onOpen={onOpen} />
    </section>
  );
}

export function WeakestAreaBlock({
  advice,
  onOpen,
  fromAccount = false,
}: {
  advice: PowerAdvice;
  onOpen: OpenWorkout;
  fromAccount?: boolean;
}) {
  const { profile } = advice;
  const test = (name: string) => (
    <button
      type="button"
      className="weakest-link"
      onClick={() => onOpen("starter", testId(name))}
    >
      {name}
    </button>
  );
  if (!profile.weakest)
    return (
      <section className="weakest" aria-label="Weakest area">
        {profile.needsWeight ? <p>{WEIGHT_PROMPT}</p> : null}
        {profile.missing.map((m) => (
          <p key={m.label}>
            No {m.label.replace(/s$/, "")} best in the last 90 days. Ride{" "}
            {test(m.test)} to set it.
          </p>
        ))}
      </section>
    );
  return (
    <section className="weakest" aria-label="Weakest area">
      <p>
        <strong>{profile.weakest.sentence}</strong>
      </p>
      <p className="weakest-note">
        Compared with riders your age{profile.estimated ? " (estimated)" : ""}.
        {fromAccount
          ? " Based on your Rides in the last 90 days."
          : " Based on Rides on this device."}
      </p>
      {advice.recoveryFirst ? <p>{RECOVERY_FIRST}</p> : null}
      <Suggestions advice={advice} onOpen={onOpen} />
      <p>
        Think this is wrong?{" "}
        <button
          type="button"
          className="weakest-link"
          onClick={() =>
            onOpen(
              "starter",
              testId(profile.weakest?.seconds === 1200 ? TEST_FTP : TEST_SHORT),
            )
          }
        >
          Ride the Power Profile test
        </button>
      </p>
    </section>
  );
}

export function useWeaknessForWorkouts(input: {
  library: Library;
  waiting: WaitingRides | undefined;
  account: SettingValues | undefined;
  accountDays: readonly FitnessDay[] | undefined;
  signedIn: boolean;
  accountWorkouts: readonly StoredWorkout[];
  startingForm: StartingForm | null;
  loadRideBests?: (() => Promise<readonly RideBests[] | null>) | undefined;
  refreshKey?: unknown;
}): PowerAdvice | null {
  const { library, waiting, signedIn, accountDays } = input;
  const [facts, setFacts] = useState<{
    bests: readonly RideBests[];
    rides: readonly RideSummary[];
    series: readonly FitnessDay[];
  } | null>(null);
  const startingFitness = input.startingForm?.fitness;
  const startingFatigue = input.startingForm?.fatigue;
  const startingAsOf = input.startingForm?.asOf;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a changed refreshKey reloads the Rides; the starting form is keyed by its values
  useEffect(() => {
    if (!waiting) return;
    let live = true;
    waiting.list().then(
      async (rides) => {
        const bests =
          signedIn && input.loadRideBests
            ? ((await input.loadRideBests()) ?? [])
            : await storedRideBests(
                { read: async (id) => (await waiting.lines(id)) ?? [] },
                rides,
              );
        const series = trainingCalendar({
          rides,
          plans: library.plans,
          today: localDay(Date.now()),
          start: fitnessStart(input.startingForm),
        }).series;
        if (live) setFacts({ bests, rides, series });
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [
    waiting,
    library,
    startingFitness,
    startingFatigue,
    startingAsOf,
    input.refreshKey,
    signedIn,
    input.loadRideBests,
  ]);
  return useMemo(() => {
    if (!facts) return null;
    const days = signedIn ? accountDays : facts.series;
    if (!days) return null;
    const form = days.length > 0 ? (days[days.length - 1]?.form ?? null) : null;
    return weaknessAdvice({
      library,
      account: input.account,
      bests: facts.bests,
      rides: facts.rides,
      own: mergeWorkouts(library.workouts, input.accountWorkouts),
      form,
    });
  }, [
    facts,
    signedIn,
    accountDays,
    library,
    input.account,
    input.accountWorkouts,
  ]);
}
