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
