import type { RideFacts } from "@turbo/core";

interface Parts {
  readonly summary: string;
  readonly bests?: string | undefined;
  readonly built?: string | undefined;
  readonly takeaway: string;
}

interface ZoneFact {
  readonly zone: string;
  readonly name: string;
  readonly seconds: number;
  readonly percent: number;
}

const NUMBER = /\d+(?:\.\d+)?/g;
const TIME =
  "(?:\\d+(?:\\.\\d+)? hours?(?: \\d+ minutes?)?|\\d+ minutes?(?: \\d+ seconds?)?|\\d+ seconds?)";
const SHARE = "\\d+(?:\\.\\d+)?%";
const SECONDS_IN_HOUR = 3600;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;

const naturalNumbers = (seconds: number): number[] => {
  const out: number[] = [];
  if (seconds < SECONDS_IN_HOUR) {
    out.push(Math.floor(seconds / 60), Math.round(seconds / 60), seconds % 60);
  } else {
    const rest = seconds % SECONDS_IN_HOUR;
    out.push(
      Math.floor(seconds / SECONDS_IN_HOUR),
      Math.floor(rest / 60),
      Math.round(rest / 60),
    );
  }
  return out;
};

const timeForms = (seconds: number): Set<string> => {
  if (seconds < 60) return new Set([`0:0:${seconds}`]);
  if (seconds < SECONDS_IN_HOUR) {
    const rest = seconds % 60;
    return new Set([
      `0:${Math.floor(seconds / 60)}:0`,
      `0:${Math.floor(seconds / 60)}:${rest}`,
      `0:${Math.round(seconds / 60)}:0`,
    ]);
  }
  const hours = Math.floor(seconds / SECONDS_IN_HOUR);
  const rest = seconds % SECONDS_IN_HOUR;
  const floor = Math.floor(rest / 60);
  const nearest = Math.round(rest / 60);
  return new Set([
    `${hours}:${floor}:0`,
    nearest === 60 ? `${hours + 1}:0:0` : `${hours}:${nearest}:0`,
  ]);
};

const timeKey = (text: string): string => {
  const part = (unit: string) =>
    new RegExp(`(\\d+(?:\\.\\d+)?) ${unit}s?`).exec(text)?.[1] ?? "0";
  return `${part("hour")}:${part("minute")}:${part("second")}`;
};

const allowedNumbers = (facts: RideFacts): Set<number> => {
  const allowed = new Set<number>([1, 2, 3, 4, 5, 6, 7, 8]);
  const walk = (value: unknown, key: string) => {
    if (typeof value === "number") {
      allowed.add(Math.abs(value));
      if (key === "seconds" || key.includes("Seconds"))
        for (const n of naturalNumbers(Math.abs(value))) allowed.add(n);
      if (key === "hours" || key === "enduranceHours")
        for (const n of naturalNumbers(Math.round(Math.abs(value) * 3600)))
          allowed.add(n);
    } else if (typeof value === "string") {
      for (const m of value.match(NUMBER) ?? []) allowed.add(Number(m));
    } else if (Array.isArray(value)) {
      for (const item of value) walk(item, key);
    } else if (isRecord(value)) {
      for (const [k, v] of Object.entries(value)) walk(v, k);
    }
  };
  walk(facts, "");
  return allowed;
};

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const zonesOf = (facts: RideFacts): ZoneFact[] => [
  ...(facts.powerZones ?? []),
  ...(facts.heartRateZones ?? []),
];

const zoneChecked = (text: string, facts: RideFacts): boolean => {
  const zones = zonesOf(facts);
  const tokens = [
    ...new Set([
      ...zones.map((z) => z.name),
      "Z1",
      "Z2",
      "Z3",
      "Z4",
      "Z5",
      "Z6",
      "Z7",
    ]),
  ]
    .filter((t) => t !== "")
    .sort((a, b) => b.length - a.length)
    .map(escapeRegex)
    .join("|");
  const zone = `\\b(${tokens})\\b`;
  const quantity = `(${TIME}|${SHARE})`;
  const patterns = [
    { re: new RegExp(`${quantity} (?:in|of) ${zone}`, "gi"), q: 1, z: 2 },
    { re: new RegExp(`${zone} \\(${quantity}\\)`, "gi"), q: 2, z: 1 },
  ];
  for (const { re, q, z } of patterns)
    for (const m of text.matchAll(re)) {
      const quantityText = m[q] ?? "";
      const zoneText = (m[z] ?? "").toLowerCase();
      const matching = zones.filter(
        (zf) =>
          zf.name.toLowerCase() === zoneText ||
          zf.zone.toLowerCase() === zoneText,
      );
      const ok = quantityText.endsWith("%")
        ? matching.some((zf) => zf.percent === Number.parseFloat(quantityText))
        : matching.some((zf) =>
            timeForms(zf.seconds).has(timeKey(quantityText)),
          );
      if (!ok) return false;
    }
  return true;
};

const cadenceChecked = (parts: string[], facts: RideFacts): boolean => {
  const known =
    facts.averageCadenceRpm !== undefined ||
    (facts.bests ?? []).some((b) => b.cadenceRpm !== undefined);
  if (!known) return !parts.some((p) => /cadence|rpm|leg speed/i.test(p));
  for (const part of parts)
    for (const sentence of part.split(/(?<=[.!?])\s+/))
      if (/cadence|leg speed/i.test(sentence) && !/rpm/i.test(sentence))
        return false;
  return true;
};

export type DebriefCheck =
  | "part"
  | "seconds"
  | "minutes"
  | "number"
  | "zone"
  | "cadence"
  | "shape";
export type DebriefFailureReason =
  | "timeout"
  | "no-answer"
  | "cut-off"
  | "no-json"
  | "refused"
  | "error";

export class DebriefFailure extends Error {
  readonly reason: DebriefFailureReason;
  readonly check: DebriefCheck | undefined;
  constructor(reason: DebriefFailureReason, check?: DebriefCheck) {
    super(`The debrief failed: ${reason}`);
    this.name = "DebriefFailure";
    this.reason = reason;
    this.check = check;
  }
}

export function debriefRefusal(
  debrief: Parts,
  facts: RideFacts,
): DebriefCheck | null {
  const { bests, built } = debrief;
  if (!bests?.trim() || !built?.trim()) return "part";
  const parts = [debrief.summary, bests, built, debrief.takeaway];
  const allowed = allowedNumbers(facts);
  for (const part of parts) {
    for (const m of part.matchAll(/(\d+) seconds?/g))
      if (Number(m[1]) >= 60) return "seconds";
    for (const m of part.matchAll(/(\d+) minutes?/g))
      if (Number(m[1]) >= 60) return "minutes";
    for (const m of part.match(NUMBER) ?? [])
      if (!allowed.has(Number(m))) return "number";
    if (!zoneChecked(part, facts)) return "zone";
  }
  return cadenceChecked(parts, facts) ? null : "cadence";
}

export function checkDebrief(debrief: Parts, facts: RideFacts): boolean {
  return debriefRefusal(debrief, facts) === null;
}
