export interface PowerSample {
  readonly ts: number;
  readonly power: number | null;
  readonly speed?: number | null;
}

export interface RebuildOptions {
  readonly smoothingSeconds?: number;
}

export type RebuiltWorkout =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly reason: "no-power" | "no-ftp" };

export const MIN_POWER_SECONDS = 60;
const SMOOTH_HALF = 7;
const FINE_SMOOTHING_SECONDS = 3;
const FINE_MIN_PIECE_SECONDS = 10;
const FINE_ROUND_SECONDS = 3;
const COAST_FLOOR = 40;
const SEED_SECONDS = 5;
const TOLERANCE = 3;
const MAX_SLOPE = 0.5;
const MIN_PIECE_SECONDS = 15;
const RAMP_RISE = 10;
const STEADY_MERGE = 5;
const ROUND_SECONDS = 15;

function at<T>(items: readonly T[], index: number): T {
  const value = items[index];
  if (value === undefined) throw new Error("index out of range");
  return value;
}

interface Span {
  start: number;
  end: number;
}

interface Shaped extends Span {
  kind: "steady" | "ramp";
  from: number;
  to: number;
  sum: number;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  const hi = sorted[mid] ?? 0;
  return sorted.length % 2 === 1 ? hi : ((sorted[mid - 1] ?? 0) + hi) / 2;
}

function fitLine(
  values: readonly number[],
  start: number,
  end: number,
): { c: number; slope: number } {
  const count = end - start;
  let sx = 0;
  let sy = 0;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < count; i++) {
    const y = values[start + i] ?? 0;
    sx += i;
    sy += y;
    sxy += i * y;
    sxx += i * i;
  }
  const denom = count * sxx - sx * sx;
  const slope = denom === 0 ? 0 : (count * sxy - sx * sy) / denom;
  return { c: (sy - slope * sx) / count, slope };
}

function mean(values: readonly number[], start: number, end: number): number {
  let sum = 0;
  for (let i = start; i < end; i++) sum += values[i] ?? 0;
  return sum / Math.max(1, end - start);
}

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${h > 0 ? `${h}h` : ""}${m > 0 ? `${m}m` : ""}${s > 0 ? `${s}s` : ""}`;
}

function repeats(lines: readonly string[]): string {
  const blocks: string[] = [];
  let single: string[] = [];
  const flush = () => {
    if (single.length > 0) blocks.push(single.join("\n"));
    single = [];
  };
  let i = 0;
  while (i < lines.length) {
    let bestK = 0;
    let bestRun = 0;
    let bestCount = 0;
    for (let k = 2; k <= 4; k++) {
      if (i + k > lines.length) break;
      let count = 1;
      while (i + (count + 1) * k <= lines.length) {
        let same = true;
        for (let j = 0; j < k; j++) {
          if (lines[i + count * k + j] !== lines[i + j]) same = false;
        }
        if (!same) break;
        count++;
      }
      if (count >= 2 && count * k > bestRun) {
        bestK = k;
        bestRun = count * k;
        bestCount = count;
      }
    }
    if (bestK > 0) {
      flush();
      blocks.push(`${bestCount}x\n${lines.slice(i, i + bestK).join("\n")}`);
      i += bestRun;
    } else {
      single.push(lines[i] ?? "");
      i++;
    }
  }
  flush();
  return blocks.join("\n\n");
}

function coarseRebuild(
  samples: readonly PowerSample[],
  ftp: number,
  seconds: number,
): RebuiltWorkout {
  const moving = [...samples]
    .sort((a, b) => a.ts - b.ts)
    .filter((s) => typeof s.speed !== "number" || s.speed > 0)
    .map((s) =>
      typeof s.power === "number" && Number.isFinite(s.power) && s.power > 0
        ? s.power
        : 0,
    );
  if (moving.filter((v) => v > 0).length < MIN_POWER_SECONDS)
    return { ok: false, reason: "no-power" };
  const w = [...moving];
  let i = 0;
  while (i < w.length) {
    if ((moving[i] ?? 0) > 0) {
      i++;
      continue;
    }
    let j = i;
    while (j < w.length && (moving[j] ?? 0) <= 0) j++;
    if (j - i >= seconds)
      for (let k = i; k < j; k++) w[k] = (COAST_FLOOR * ftp) / 100;
    i = j;
  }
  const blocks: { start: number; end: number }[] = [];
  for (let s = 0; s < w.length; s += seconds)
    blocks.push({ start: s, end: Math.min(w.length, s + seconds) });
  const last = blocks[blocks.length - 1];
  const prev = blocks[blocks.length - 2];
  if (last && prev && last.end - last.start < seconds) {
    prev.end = last.end;
    blocks.pop();
  }
  const steps: { start: number; end: number }[] = [];
  for (const b of blocks) {
    const step = steps[steps.length - 1];
    if (
      step &&
      (Math.abs(mean(w, b.start, b.end) - mean(w, step.start, step.end)) *
        100) /
        ftp <
        STEADY_MERGE
    )
      step.end = b.end;
    else steps.push({ ...b });
  }
  const lines = steps.map(
    (p) =>
      `-${formatDuration(p.end - p.start)} ${Math.round((mean(w, p.start, p.end) * 100) / ftp)}%`,
  );
  return { ok: true, text: repeats(lines) };
}

export function rebuildWorkout(
  samples: readonly PowerSample[],
  ftp: number,
  options: RebuildOptions = {},
): RebuiltWorkout {
  const fine =
    options.smoothingSeconds !== undefined &&
    options.smoothingSeconds <= FINE_SMOOTHING_SECONDS;
  const smoothHalf =
    options.smoothingSeconds === undefined
      ? SMOOTH_HALF
      : Math.max(0, Math.floor(options.smoothingSeconds / 2));
  const minPiece = fine ? FINE_MIN_PIECE_SECONDS : MIN_PIECE_SECONDS;
  const roundSeconds = fine ? FINE_ROUND_SECONDS : ROUND_SECONDS;
  if (!Number.isFinite(ftp) || ftp <= 0) return { ok: false, reason: "no-ftp" };
  if (
    options.smoothingSeconds !== undefined &&
    options.smoothingSeconds > FINE_SMOOTHING_SECONDS
  )
    return coarseRebuild(samples, ftp, options.smoothingSeconds);
  const w = [...samples]
    .sort((a, b) => a.ts - b.ts)
    .flatMap((s): number[] => {
      const power =
        typeof s.power === "number" && Number.isFinite(s.power) ? s.power : 0;
      if (typeof s.speed === "number")
        return s.speed > 0 ? [Math.max(0, power)] : [];
      return power > 0 ? [power] : [];
    });
  const n = w.length;
  if (w.filter((v) => v > 0).length < MIN_POWER_SECONDS)
    return { ok: false, reason: "no-power" };

  const m = w.map((_, i) =>
    median(
      w.slice(Math.max(0, i - smoothHalf), Math.min(n - 1, i + smoothHalf) + 1),
    ),
  );

  const pieces: Span[] = [];
  for (let s = 0; s < n; s += SEED_SECONDS)
    pieces.push({ start: s, end: Math.min(n, s + SEED_SECONDS) });

  const joinCost = (a: Span, b: Span): number => {
    const { c, slope } = fitLine(m, a.start, b.end);
    if ((Math.abs(slope) * 100) / ftp > MAX_SLOPE) return Infinity;
    let worst = 0;
    for (let i = a.start; i < b.end; i++) {
      worst = Math.max(
        worst,
        Math.abs((m[i] ?? 0) - (c + slope * (i - a.start))),
      );
    }
    return (worst * 100) / ftp;
  };

  const costs: number[] = [];
  for (let i = 0; i + 1 < pieces.length; i++)
    costs.push(joinCost(at(pieces, i), at(pieces, i + 1)));
  for (;;) {
    let best = -1;
    let bestCost = Infinity;
    for (let i = 0; i < costs.length; i++) {
      const cost = costs[i] ?? Infinity;
      if (cost < bestCost) {
        bestCost = cost;
        best = i;
      }
    }
    if (best < 0 || bestCost > TOLERANCE) break;
    pieces.splice(best, 2, {
      start: at(pieces, best).start,
      end: at(pieces, best + 1).end,
    });
    costs.splice(best, 1);
    if (best > 0)
      costs[best - 1] = joinCost(at(pieces, best - 1), at(pieces, best));
    if (best < costs.length)
      costs[best] = joinCost(at(pieces, best), at(pieces, best + 1));
  }

  for (;;) {
    if (pieces.length <= 1) break;
    const idx = pieces.findIndex((p) => p.end - p.start < minPiece);
    if (idx < 0) break;
    const piece = at(pieces, idx);
    const level = mean(m, piece.start, piece.end);
    const before = pieces[idx - 1];
    const after = pieces[idx + 1];
    const toBefore =
      before !== undefined &&
      (after === undefined ||
        Math.abs((m[before.end - 1] ?? 0) - level) <=
          Math.abs((m[after.start] ?? 0) - level));
    if (toBefore && before) {
      before.end = piece.end;
      pieces.splice(idx, 1);
    } else if (after) {
      after.start = piece.start;
      pieces.splice(idx, 1);
    }
  }

  if (fine) {
    for (let i = 0; i + 1 < pieces.length; i++) {
      const a = at(pieces, i);
      const b = at(pieces, i + 1);
      const la = mean(w, a.start, a.end);
      const lb = mean(w, b.start, b.end);
      let bestAt = a.end;
      let bestErr = Infinity;
      const lo = Math.max(a.start + 1, a.end - SEED_SECONDS);
      const hi = Math.min(b.end - 1, a.end + SEED_SECONDS);
      for (let cut = lo; cut <= hi; cut++) {
        let err = 0;
        for (let k = lo - SEED_SECONDS; k < hi + SEED_SECONDS; k++) {
          if (k < a.start || k >= b.end) continue;
          const d = (w[k] ?? 0) - (k < cut ? la : lb);
          err += d * d;
        }
        if (err < bestErr) {
          bestErr = err;
          bestAt = cut;
        }
      }
      a.end = bestAt;
      b.start = bestAt;
    }
  }

  let shaped: Shaped[] = pieces.map((p) => {
    const { c, slope } = fitLine(w, p.start, p.end);
    const from = c;
    const to = c + slope * (p.end - p.start - 1);
    const sum = mean(w, p.start, p.end) * (p.end - p.start);
    if ((Math.abs(to - from) * 100) / ftp >= RAMP_RISE) {
      return {
        ...p,
        kind: "ramp" as const,
        from: Math.round((Math.max(0, from) * 100) / ftp),
        to: Math.round((Math.max(0, to) * 100) / ftp),
        sum,
      };
    }
    const level = Math.round((mean(w, p.start, p.end) * 100) / ftp);
    return { ...p, kind: "steady" as const, from: level, to: level, sum };
  });

  for (;;) {
    const i = shaped.findIndex((p, j) => {
      const next = shaped[j + 1];
      return (
        p.kind === "steady" &&
        next !== undefined &&
        next.kind === "steady" &&
        Math.abs(p.from - next.from) < STEADY_MERGE
      );
    });
    if (i < 0) break;
    const a = at(shaped, i);
    const b = at(shaped, i + 1);
    const sum = a.sum + b.sum;
    const level = Math.round(((sum / (b.end - a.start)) * 100) / ftp);
    shaped = [
      ...shaped.slice(0, i),
      {
        start: a.start,
        end: b.end,
        kind: "steady",
        from: level,
        to: level,
        sum,
      },
      ...shaped.slice(i + 2),
    ];
  }

  const round = (s: number) => roundSeconds * Math.round(s / roundSeconds);
  const lines: string[] = [];
  for (const p of shaped) {
    const seconds = round(p.end === n ? n : p.end) - round(p.start);
    if (seconds <= 0) continue;
    const target =
      p.kind === "ramp"
        ? `ramp ${p.from}-${p.to}%`
        : `${fine ? Math.max(COAST_FLOOR, p.from) : p.from}%`;
    lines.push(`-${formatDuration(seconds)} ${target}`);
  }
  return { ok: true, text: repeats(lines) };
}
