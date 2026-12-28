import type { RideFacts, RideFactsZone } from "@turbo/core";
import type { Debrief } from "./RideDebrief.js";

const HARD = "This was hard work. Take an easy day before your next hard Ride.";

const TYPES: Record<
  NonNullable<RideFacts["rideType"]>,
  { name: string; takeaway: string; hard: boolean }
> = {
  "easy riding with repeated hard efforts": {
    name: "Easy riding with repeated hard efforts.",
    takeaway: HARD,
    hard: true,
  },
  "hard efforts": { name: "Hard efforts.", takeaway: HARD, hard: true },
  threshold: { name: "Threshold ride.", takeaway: HARD, hard: false },
  tempo: {
    name: "Tempo ride.",
    takeaway:
      "Steady, fairly hard work. An easy day after it helps you gain from it.",
    hard: false,
  },
  endurance: {
    name: "Endurance ride.",
    takeaway: "Steady riding like this builds your base. Do it often.",
    hard: false,
  },
  recovery: {
    name: "Recovery ride.",
    takeaway:
      "An easy day well spent. You should be fresher for your next hard Ride.",
    hard: false,
  },
  mixed: {
    name: "Mixed ride.",
    takeaway:
      "A bit of everything. To build one thing most, keep a Ride to one kind of effort.",
    hard: false,
  },
};

const AREAS: Record<string, string> = {
  recovery:
    "Recovery: easy riding that helps you be fresh for the next hard Ride.",
  "aerobic endurance":
    "Aerobic endurance: riding for longer and recovering faster between efforts.",
  "muscular endurance":
    "Muscular endurance: holding a strong, steady pace for longer.",
  "threshold power":
    "Threshold power: raising the hard pace you can hold for about an hour.",
  VO2max: "VO2max: using more oxygen in hard efforts of a few minutes.",
  "anaerobic capacity":
    "Anaerobic capacity: repeating very hard efforts of up to two minutes.",
  "sprint power": "Sprint power: more power for a few seconds.",
};

const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function duration(total: number): string {
  const s = Math.round(total);
  if (s < 60) return unit(s, "second");
  if (s < 3600) return unit(Math.floor(s / 60), "minute");
  const h = unit(Math.floor(s / 3600), "hour");
  const m = Math.floor((s % 3600) / 60);
  return m > 0 ? `${h} ${unit(m, "minute")}` : h;
}

function zoneSentences(zones: readonly RideFactsZone[], hard: boolean) {
  const used = zones
    .map((z, i) => ({ z, i }))
    .filter(({ z }) => z.seconds > 0)
    .sort((a, b) => b.z.seconds - a.z.seconds || a.i - b.i)
    .slice(0, 2)
    .map(({ z }) => `${z.name} (${duration(z.seconds)})`);
  const out: string[] = [];
  if (used[0])
    out.push(
      used[1]
        ? `Most time in ${used[0]}, then ${used[1]}.`
        : `Most time in ${used[0]}.`,
    );
  if (hard) {
    const above = zones
      .filter((z) => ["Z5", "Z6", "Z7"].includes(z.zone))
      .reduce((sum, z) => sum + z.seconds, 0);
    if (above > 0) out.push(`${duration(above)} was above threshold.`);
  }
  return out;
}

function loadPhrase(facts: RideFacts): string | undefined {
  if (facts.load === undefined) return undefined;
  if (facts.plannedLoad === undefined) return `load ${facts.load}`;
  return `load ${facts.load} of ${facts.plannedLoad} planned`;
}

export function writeDebrief(facts: RideFacts): Debrief | null {
  const type = facts.rideType ? TYPES[facts.rideType] : undefined;
  const numbers = [
    facts.rideTimeSeconds !== undefined
      ? duration(facts.rideTimeSeconds)
      : undefined,
    facts.averagePowerWatts !== undefined
      ? `${facts.averagePowerWatts} W average`
      : undefined,
    loadPhrase(facts),
  ].filter((p) => p !== undefined);
  const zones = facts.powerZones ?? facts.heartRateZones ?? [];
  const summary = [
    type?.name,
    numbers.length > 0 ? `${numbers.join(", ")}.` : undefined,
    ...zoneSentences(zones, type?.hard ?? false),
  ]
    .filter((p) => p !== undefined)
    .join(" ");
  const bests = (facts.bests ?? [])
    .map(
      (b) =>
        `${b.duration}: ${b.watts} W` +
        (b.cadenceRpm !== undefined ? ` at ${b.cadenceRpm} rpm` : "") +
        (b.newBest ? ", a new best" : ""),
    )
    .join("\n");
  const areas = facts.built ?? [];
  const lines = areas
    .filter((a) => a !== "recovery" || areas.length === 1)
    .flatMap((a) => (AREAS[a] ? [AREAS[a]] : []));
  const now = facts.lastFourWeeks?.enduranceHours;
  const before = facts.fourWeeksBefore?.enduranceHours;
  if (facts.enduranceBase && now && before && now > 0 && before > 0)
    lines.push(
      `Your endurance base is ${facts.enduranceBase}: ${duration(now * 3600)} of endurance riding in the four weeks before this Ride, against ${duration(before * 3600)} in the four before that.`,
    );
  const built = lines.join("\n");
  const takeaway = type?.takeaway ?? "";
  if (!summary && !bests && !built && !takeaway) return null;
  return {
    summary,
    ...(bests ? { bests } : {}),
    ...(built ? { built } : {}),
    takeaway,
  };
}
