import type { Workout, WorkoutStep } from "./workout.js";

function durationText(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.round(seconds % 60);
  return `${h > 0 ? `${h}h` : ""}${m > 0 ? `${m}m` : ""}${s > 0 ? `${s}s` : ""}`;
}

function stepLine(step: WorkoutStep): string {
  const t = step.target;
  let target: string;
  if (step.heartRate && t.kind === "steady") {
    target = `${Math.round(t.value)}%`;
  } else if (t.kind === "ramp") {
    target = `ramp ${t.from}-${t.to}${t.unit}`;
  } else {
    target = `${t.value}${t.unit}`;
  }
  return `- ${durationText(step.durationSeconds)} ${target}`;
}

export function intervalsWorkoutText(workout: Workout): string {
  const steps = workout.steps;
  const blocks: string[] = [];
  let i = 0;
  while (i < steps.length) {
    const first = steps[i];
    if (!first) break;
    if (!first.repetition) {
      blocks.push(stepLine(first));
      i += 1;
      continue;
    }
    let n = 0;
    while (steps[i + n]?.repetition?.index === 1) n += 1;
    if (n === 0) n = 1;
    const lines = steps.slice(i, i + n).map(stepLine);
    blocks.push(`${first.repetition.count}x\n${lines.join("\n")}`);
    i += n * first.repetition.count;
  }
  const out: string[] = [];
  let run: string[] = [];
  for (const b of blocks) {
    if (b.includes("x\n")) {
      if (run.length) out.push(run.join("\n"));
      run = [];
      out.push(b);
    } else run.push(b);
  }
  if (run.length) out.push(run.join("\n"));
  return out.join("\n\n");
}
