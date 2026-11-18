import { parseWorkout } from "@turbo/core";

export function heartRateWarnings(
  text: string,
  thresholdHeartRate: number | null,
  strapConnected: boolean,
): string[] {
  const parsed = parseWorkout(text, thresholdHeartRate);
  if (!parsed.ok) return [];
  const steps = parsed.workout.steps.filter((s) => s.heartRate);
  if (steps.length === 0) return [];
  const warnings: string[] = [];
  if (!strapConnected)
    warnings.push(
      "No heart-rate strap is connected, so Heart-rate Steps will ride at their starting power. Connect a strap on the Devices tab to hold your heart rate.",
    );
  if (steps.some((s) => s.heartRate?.targetBpm === null))
    warnings.push(
      "Some Heart-rate Steps need your Threshold Heart Rate and will ride at their starting power. Set it in your Profile.",
    );
  return warnings;
}
