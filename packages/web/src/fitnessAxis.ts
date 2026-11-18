import type { FitnessDay, FitnessRange } from "@turbo/core";

export interface DateTick {
  index: number;
  label: string;
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const monthName = (date: string) => MONTHS[Number(date.slice(5, 7)) - 1] ?? "";
const dayLabel = (date: string) =>
  `${Number(date.slice(8, 10))} ${monthName(date)}`;

export function dateTicks(
  days: readonly FitnessDay[],
  range: FitnessRange,
): DateTick[] {
  const n = days.length;
  const edge = Math.max(1, Math.round(n * 0.08));
  const inside = (i: number) => i >= edge && i < n - edge;
  if (range === "6 weeks" || range === "next month") {
    const ticks: DateTick[] = [];
    for (let i = 0; i < n; i += 7) {
      if (inside(i))
        ticks.push({ index: i, label: dayLabel(days[i]?.date ?? "") });
    }
    return ticks;
  }
  const monthStarts = days
    .map((d, i) => ({ d, i }))
    .filter(({ d, i }) => d.date.endsWith("-01") && inside(i));
  const every = Math.max(1, Math.ceil(monthStarts.length / 6));
  return monthStarts
    .filter((_, k) => k % every === 0)
    .map(({ d, i }) => ({
      index: i,
      label:
        d.date.slice(5, 7) === "01" || range === "all"
          ? `${monthName(d.date)} ${d.date.slice(2, 4)}`
          : monthName(d.date),
    }));
}

export function gridValues(top: number): number[] {
  const rough = top / 4;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= rough) ?? mag * 10;
  const values: number[] = [];
  for (let v = 0; v <= top; v += step) values.push(v);
  return values;
}
