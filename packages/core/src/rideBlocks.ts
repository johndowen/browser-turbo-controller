import { readOutdoorRide } from "./outdoorStore.js";
import { foldRideFile } from "./ride.js";

export interface RideBlock {
  readonly seconds: number;
  readonly fromPercent: number;
  readonly toPercent: number;
}

const COOLDOWN_KEY = -1;

const round = (x: number): number => Math.round(x * 10) / 10;

function fitLine(powers: readonly number[]): [number, number] {
  const n = powers.length;
  const meanX = (n - 1) / 2;
  const meanY = powers.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  powers.forEach((p, i) => {
    num += (i - meanX) * (p - meanY);
    den += (i - meanX) ** 2;
  });
  const slope = num / den;
  return [meanY - slope * meanX, meanY + slope * (n - 1 - meanX)];
}

export function rideBlocks(lines: readonly string[]): RideBlock[] | null {
  try {
    if (readOutdoorRide(lines) !== null) return null;
    const state = foldRideFile(lines);
    if (state.phase !== "finished" || state.ftp <= 0) return null;
    const groups: { key: number; powers: number[] }[] = [];
    let drawable = false;
    for (const lap of state.laps) {
      if (lap.sampleCount === 0) continue;
      const key =
        lap.kind === "cooldown"
          ? COOLDOWN_KEY
          : (lap.stepIndex ?? COOLDOWN_KEY);
      if (lap.kind !== "cooldown") drawable = true;
      const powers = state.samples
        .slice(lap.firstSample, lap.firstSample + lap.sampleCount)
        .map((s) => s.power);
      const last = groups[groups.length - 1];
      if (last && last.key === key) last.powers.push(...powers);
      else groups.push({ key, powers });
    }
    if (!drawable) return null;
    return groups.map((g) => {
      const step = g.key === COOLDOWN_KEY ? undefined : state.plan.steps[g.key];
      const mean = g.powers.reduce((a, b) => a + b, 0) / g.powers.length;
      const [from, to] =
        step?.target.kind === "ramp" && g.powers.length >= 2
          ? fitLine(g.powers)
          : [mean, mean];
      return {
        seconds: g.powers.length,
        fromPercent: round((from / state.ftp) * 100),
        toPercent: round((to / state.ftp) * 100),
      };
    });
  } catch {
    return null;
  }
}
