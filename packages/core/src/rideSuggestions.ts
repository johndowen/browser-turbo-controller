import { formZone } from "./fitness.js";
import { mainZone } from "./mainZone.js";
import { estimatePlanLoad, type PlannedWorkout } from "./plannedWorkouts.js";
import type { SeasonPhase } from "./seasonPlan.js";
import type { PlanWeek } from "./trainingPlan.js";
import { ZONES, type Zone } from "./zones.js";

export const SUGGESTION_COUNT = 3;
const BAND = 0.2;
const HARD_LOAD_RATIO = 1.5;
const HISTORY_DAYS = 28;
const RECENT_DAYS = 3;
const LOAD_WINDOW_DAYS = RECENT_DAYS + 1;

export interface SuggestionRide {
  readonly date: string;
  readonly load: number;
  readonly seconds: number;
  readonly z4plusShare: number;
  readonly name?: string;
  readonly mainZone?: string;
}

export interface SuggestionInput {
  readonly today: string;
  readonly ftp: number;
  readonly form: number;
  readonly plans: readonly PlannedWorkout[];
  readonly rides: readonly SuggestionRide[];
  readonly library: readonly { readonly name: string; readonly text: string }[];
  readonly outline: readonly PlanWeek[] | null;
  readonly phase?: SeasonPhase;
  readonly peakGoal?: string;
  readonly weakZone?: string;
  readonly holdFitness?: number | null;
}

export interface RideSuggestion {
  readonly name: string;
  readonly text: string;
  readonly load: number;
  readonly mainZone: Zone;
  readonly reason: string;
}

const pad = (n: number) => String(n).padStart(2, "0");
const addDays = (k: string, n: number) => {
  const [y = 0, m = 1, d = 1] = k.split("-").map(Number);
  const e = new Date(y, m - 1, d + n);
  return `${e.getFullYear()}-${pad(e.getMonth() + 1)}-${pad(e.getDate())}`;
};

function history(rides: readonly SuggestionRide[], today: string) {
  const first = addDays(today, -HISTORY_DAYS);
  const byDay = new Map<string, number>();
  for (const r of rides)
    if (r.date >= first && r.date < today)
      byDay.set(r.date, (byDay.get(r.date) ?? 0) + r.load);
  return byDay;
}

export function usualDailyLoad(
  rides: readonly SuggestionRide[],
  today: string,
): number {
  const loads = [...history(rides, today).values()].sort((a, b) => a - b);
  if (loads.length === 0) return 0;
  const mid = Math.floor(loads.length / 2);
  return loads.length % 2
    ? (loads[mid] ?? 0)
    : ((loads[mid - 1] ?? 0) + (loads[mid] ?? 0)) / 2;
}

export function averageDailyLoad(
  rides: readonly SuggestionRide[],
  today: string,
): number {
  let total = 0;
  for (const v of history(rides, today).values()) total += v;
  return total / HISTORY_DAYS;
}

const zoneIndex = (z: Zone) => ZONES.findIndex((x) => x.id === z.id);
const isLow = (z: Zone) => zoneIndex(z) <= 1;

interface Candidate extends RideSuggestion {
  readonly hard: boolean;
}

export function suggestRides(input: SuggestionInput): RideSuggestion[] {
  return planSuggestions(input).picked;
}

const PHASE_LABEL: Record<SeasonPhase, string> = {
  "race season": "Race season: ",
  base: "Base: ",
  build: "Build: ",
  hold: "Hold: ",
  peak: "Peak: ",
};

export function heldPlanReason(input: SuggestionInput): string | null {
  return planSuggestions(input).held;
}

function planSuggestions(input: SuggestionInput): {
  picked: RideSuggestion[];
  held: string | null;
} {
  let held: string | null = null;
  const { today, ftp, form, rides } = input;
  const usual = usualDailyLoad(rides, today);
  const average = averageDailyLoad(rides, today);
  const make = (
    name: string,
    text: string,
    knownLoad: number | null,
    reason: string,
  ): Candidate | null => {
    const zone = mainZone(text, ftp);
    const load = knownLoad ?? estimatePlanLoad(text, ftp);
    if (!zone || load === null) return null;
    return {
      name,
      text,
      load,
      mainZone: zone,
      reason,
      hard: zoneIndex(zone) >= 3 || load >= HARD_LOAD_RATIO * average,
    };
  };

  const isHardRide = (r: SuggestionRide) =>
    r.z4plusShare > 0.5 || r.load >= HARD_LOAD_RATIO * average;
  const rideHard = (day: string) =>
    rides.some((r) => r.date === day && isHardRide(r));
  const hardDays = [1, 2, 3].map((n) => rideHard(addDays(today, -n)));
  const twoInARow = hardDays[0] === true && hardDays[1] === true;
  const highRisk = formZone(form).name === "High risk";
  const recoveryOnly = highRisk || twoInARow;
  const capped = !(form >= 5 && !hardDays.some(Boolean));
  const recoveryReason = highRisk
    ? "Form is in High risk, so an easy ride"
    : "You rode two hard days in a row, so an easy ride";
  const afterHard = !recoveryOnly && hardDays[0] === true;
  const allowed = (c: Candidate) =>
    recoveryOnly
      ? isLow(c.mainZone) && c.load < usual
      : !afterHard || zoneIndex(c.mainZone) <= 1 || c.load <= usual;

  const week =
    input.outline?.find(
      (w) => w.start <= today && today < addDays(w.start, 7),
    ) ?? null;
  const ridden = new Set(rides.map((r) => r.date));
  const weekPlans = week
    ? input.plans.filter(
        (p) => p.date >= week.start && p.date < addDays(week.start, 7),
      )
    : [];
  const asPlan = (p: PlannedWorkout, reason: string) =>
    make(p.name, p.text, p.load, reason);
  const planCandidates: Candidate[] = [];
  const todays = weekPlans.find((p) => p.date === today);
  if (todays && !ridden.has(today)) {
    const c = asPlan(todays, "Planned for today");
    if (c) planCandidates.push(c);
  }
  const others = weekPlans
    .filter((p) => p.date !== today && !ridden.has(p.date))
    .sort((a, b) => {
      const au = a.date > today;
      const bu = b.date > today;
      if (au !== bu) return au ? -1 : 1;
      return au ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date);
    });
  for (const p of others) {
    const c = asPlan(p, `Planned for ${p.date} this week`);
    if (c) planCandidates.push(c);
  }

  const libraryCandidates = input.library
    .map((w) => make(w.name, w.text, null, ""))
    .filter((c): c is Candidate => c !== null)
    .sort((a, b) => Math.abs(a.load - usual) - Math.abs(b.load - usual));
  const inBand = (c: Candidate) =>
    Math.abs(c.load - usual) <= BAND * usual + 1e-9;
  const holdTarget =
    input.phase === "hold" && typeof input.holdFitness === "number"
      ? input.holdFitness
      : null;
  let libraryOrdered: Candidate[] = libraryCandidates;
  if (holdTarget !== null) {
    libraryOrdered = [...libraryCandidates].sort(
      (a, b) => Math.abs(a.load - holdTarget) - Math.abs(b.load - holdTarget),
    );
  } else if (!recoveryOnly) {
    libraryOrdered = [
      ...libraryCandidates.filter(inBand),
      ...libraryCandidates.filter((c) => !inBand(c)),
    ];
  }

  const weakZoneInfo =
    input.phase === "build" && input.weakZone
      ? ZONES.find((z) => z.id === input.weakZone)
      : undefined;
  const weakFirst = weakZoneInfo
    ? libraryOrdered.find((c) => c.mainZone.id === weakZoneInfo.id)
    : undefined;
  if (weakFirst)
    libraryOrdered = [
      weakFirst,
      ...libraryOrdered.filter((c) => c !== weakFirst),
    ];
  const libraryReason = (c: Candidate) =>
    c === weakFirst && weakZoneInfo
      ? `Your weakest area, ${weakZoneInfo.id} ${weakZoneInfo.name}`
      : `Close to your usual load of ${Math.round(usual)} for a ride like this`;

  const sharp = (c: Candidate) =>
    zoneIndex(c.mainZone) >= 4 && c.load < 0.5 * usual;
  if (input.phase === "peak")
    libraryOrdered = [
      ...libraryOrdered.filter(sharp).slice(0, 1),
      ...libraryOrdered.filter((c) => !sharp(c)),
    ];

  const recentNames = new Set(
    rides
      .filter((r) => r.date >= addDays(today, -RECENT_DAYS) && r.date < today)
      .flatMap((r) => (r.name ? [r.name] : [])),
  );
  const recentHardZones = new Set(
    rides
      .filter(
        (r) =>
          r.date >= addDays(today, -RECENT_DAYS) &&
          r.date < today &&
          isHardRide(r),
      )
      .flatMap((r) => (r.mainZone ? [r.mainZone] : [])),
  );
  const lastHard = [1, 2, 3].find((n) => hardDays[n - 1]);
  const lastHardDaysAgo = lastHard ?? 0;
  const lastHardZone = rides.find(
    (r) =>
      r.date === addDays(today, -lastHardDaysAgo) &&
      r.mainZone &&
      isHardRide(r),
  )?.mainZone;
  const lastHardZoneName = ZONES.find((z) => z.id === lastHardZone)?.name;
  const recentLoad = rides
    .filter((r) => r.date >= addDays(today, -RECENT_DAYS) && r.date < today)
    .reduce((t, r) => t + r.load, 0);
  const windowLoadCeiling = LOAD_WINDOW_DAYS * average * (1 + BAND);
  const picked: Candidate[] = [];
  const names = new Set<string>();
  let hardCount = 0;
  let topEndSkipped = false;
  const take = (c: Candidate, reason: string) => {
    if (picked.length >= SUGGESTION_COUNT || names.has(c.name)) return;
    const hold = (why: string) => {
      if (c.reason === "Planned for today" && held === null)
        held = `Not suggested: ${why}`;
    };
    if (input.phase === "base" && zoneIndex(c.mainZone) >= 5) {
      topEndSkipped = true;
      return hold("top-end work waits for the build");
    }
    if (
      input.phase === "peak" &&
      !(isLow(c.mainZone) && c.load < usual) &&
      !(sharp(c) && picked.length === 0)
    )
      return hold(`too much load before ${input.peakGoal ?? "your goal"}`);
    if (
      holdTarget !== null &&
      c.reason === "" &&
      picked.some((p) => p.mainZone.id === c.mainZone.id)
    )
      return;
    if (recentNames.has(c.name))
      return hold(`you rode ${c.name} in the last 3 days`);
    if (recentHardZones.has(c.mainZone.id))
      return hold("it repeats the zone of a hard ride in the last 3 days");
    if (input.phase === "race season" && afterHard && !isLow(c.mainZone))
      return hold("in race season, the day after a hard ride is easy");
    if (!allowed(c))
      return hold(
        recoveryOnly
          ? "you need an easy ride"
          : "too hard after yesterday's hard ride",
      );
    if (recentLoad + c.load > windowLoadCeiling + 1e-9)
      return hold("it would take your last 4 days over your usual load");
    if (capped && c.hard && hardCount >= 1)
      return hold("another hard ride is already suggested");
    if (c.hard) hardCount += 1;
    names.add(c.name);
    let fullReason = reason;
    const zoneRank = zoneIndex(c.mainZone);
    if (topEndSkipped && zoneRank >= 1 && zoneRank <= 2) {
      topEndSkipped = false;
      fullReason = "Base: top-end work waits for the build";
    }
    if (recoveryOnly) fullReason = `${recoveryReason}. ${reason}`;
    else if (afterHard)
      fullReason = `Easy or lighter, after yesterday's ${lastHardZoneName ?? "hard"} ride. ${reason}`;
    else if (lastHard && lastHardZoneName)
      fullReason = `${lastHardDaysAgo} days after your last ${lastHardZoneName} ride. ${reason}`;
    if (holdTarget !== null && c.reason === "")
      fullReason = `Hold: about ${Math.round(holdTarget)} a day keeps your Fitness near ${Math.round(holdTarget)}`;
    if (input.phase === "peak")
      fullReason = `Peak: keeping fresh for ${input.peakGoal ?? "your goal"}`;
    const label = input.phase ? PHASE_LABEL[input.phase] : undefined;
    if (label && !fullReason.startsWith(label))
      fullReason = `${label}${fullReason}`;
    picked.push({ ...c, reason: fullReason });
  };

  const behind = week && !recoveryOnly ? behindZ4(rides, week, today) : false;
  if (behind) {
    const z4 = planCandidates.find((c) => zoneIndex(c.mainZone) >= 3);
    if (z4) take(z4, "Threshold-and-above time is behind the plan this week");
  }
  const preferred = recoveryOnly
    ? [...planCandidates.filter((c) => isLow(c.mainZone)), ...planCandidates]
    : planCandidates;
  for (const c of preferred) take(c, c.reason);
  for (const c of libraryOrdered) take(c, libraryReason(c));
  return { picked: picked.map(({ hard: _hard, ...s }) => s), held };
}

function behindZ4(
  rides: readonly SuggestionRide[],
  week: PlanWeek,
  today: string,
): boolean {
  let z4 = 0;
  let all = 0;
  for (const r of rides)
    if (r.date >= week.start && r.date < today) {
      z4 += r.z4plusShare * r.seconds;
      all += r.seconds;
    }
  return all > 0 && z4 / all < week.z4plusShare - 1e-9;
}
