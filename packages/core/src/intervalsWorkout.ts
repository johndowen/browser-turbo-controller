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

interface Block {
  repeated: boolean;
  text: string;
}

function blocksOf(steps: readonly WorkoutStep[]): Block[] {
  const blocks: Block[] = [];
  let i = 0;
  while (i < steps.length) {
    const first = steps[i];
    if (!first) break;
    if (!first.repetition) {
      blocks.push({ repeated: false, text: stepLine(first) });
      i += 1;
      continue;
    }
    let length = 0;
    while (steps[i + length]?.repetition?.index === 1) length += 1;
    if (length === 0) length = 1;
    const lines = steps.slice(i, i + length).map(stepLine);
    blocks.push({
      repeated: true,
      text: `${first.repetition.count}x\n${lines.join("\n")}`,
    });
    i += length * first.repetition.count;
  }
  return blocks;
}

export function intervalsWorkoutText(workout: Workout): string {
  const paragraphs: string[] = [];
  let run: string[] = [];
  const flushRun = () => {
    if (run.length > 0) paragraphs.push(run.join("\n"));
    run = [];
  };
  for (const block of blocksOf(workout.steps)) {
    if (block.repeated) {
      flushRun();
      paragraphs.push(block.text);
    } else {
      run.push(block.text);
    }
  }
  flushRun();
  return paragraphs.join("\n\n");
}
