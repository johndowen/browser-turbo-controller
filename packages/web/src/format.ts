/** Durations for stat boxes, e.g. 1h13m, 8m30s, 45s. */
export function formatDuration(totalSeconds: number): string {
  const s = Math.round(totalSeconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const x = s % 60;
  if (h) return `${h}h${String(m).padStart(2, "0")}m`;
  if (m) return x ? `${m}m${String(x).padStart(2, "0")}s` : `${m}m`;
  return `${x}s`;
}

/** Clock time for graph axes and readouts, e.g. 1:05:00 or 8:30. */
export function formatClock(totalSeconds: number): string {
  const s = Math.round(totalSeconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const x = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`;
}

/** "Mon, 9 Nov" for a local date key (YYYY-MM-DD); display only. */
export function dayLabel(key: string): string {
  const [y = 1970, m = 1, d = 1] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

/** "9 Nov – 15 Nov 2026" for a week from its Monday and Sunday keys. */
export function weekRangeLabel(monday: string, sunday: string): string {
  const at = (key: string) => {
    const [y = 1970, m = 1, d = 1] = key.split("-").map(Number);
    return new Date(y, m - 1, d);
  };
  return `${at(monday).toLocaleDateString(undefined, { day: "numeric", month: "short" })} – ${at(sunday).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;
}
