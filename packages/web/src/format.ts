import { type HeartRateLapTarget, localDay } from "@turbo/core";

export function formatDuration(totalSeconds: number): string {
  const s = Math.round(totalSeconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const x = s % 60;
  if (h) return `${h}h${String(m).padStart(2, "0")}m`;
  if (m) return x ? `${m}m${String(x).padStart(2, "0")}s` : `${m}m`;
  return `${x}s`;
}

export function formatClock(totalSeconds: number): string {
  const s = Math.round(totalSeconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const x = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`;
}

export function heartRateTargetText(target: HeartRateLapTarget | null): string {
  if (target === null) return "–";
  return target.plannedBpm === target.finalBpm
    ? `${target.plannedBpm} bpm`
    : `${target.plannedBpm} → ${target.finalBpm} bpm`;
}

export function timeOnTargetText(seconds: number | null): string | null {
  return seconds === null ? null : `${formatClock(seconds)} on target`;
}

export function dayLabel(key: string): string {
  const [y = 1970, m = 1, d = 1] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

export function rideWhen(startedAt: number): string {
  return `${dayLabel(localDay(startedAt))} · ${new Date(startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

export function weekRangeLabel(monday: string, sunday: string): string {
  const at = (key: string) => {
    const [y = 1970, m = 1, d = 1] = key.split("-").map(Number);
    return new Date(y, m - 1, d);
  };
  return `${at(monday).toLocaleDateString(undefined, { day: "numeric", month: "short" })} – ${at(sunday).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;
}

export function comingWeekLabel(
  monday: string,
  sunday: string,
  today: string,
): string {
  const at = (key: string) => {
    const [y = 1970, m = 1, d = 1] = key.split("-").map(Number);
    return new Date(y, m - 1, d);
  };
  const year = today.slice(0, 4);
  const withYear = sunday.slice(0, 4) !== year && monday.slice(0, 4) !== year;
  const f = new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" as const } : {}),
  });
  if (!withYear && monday.slice(0, 4) !== sunday.slice(0, 4))
    return `${f.format(at(monday))}\u2009–\u2009${f.format(at(sunday))}`;
  return f.formatRange(at(monday), at(sunday));
}

export function dateLabel(key: string): string {
  const [y = 1970, m = 1, d = 1] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function cardRideName(name: string): string {
  return name.replace(
    /^(Outdoor Ride|Indoor Ride|Ride) \d{4}-\d{2}-\d{2}$/,
    "$1",
  );
}
