export type CoachLineKind =
  | "settle"
  | "push"
  | "fierce"
  | "countdown"
  | "release"
  | "praise";

export type CoachStyle = "calm" | "driving" | "drill-sergeant";

export const COACH_STYLES: readonly {
  readonly value: CoachStyle;
  readonly label: string;
}[] = [
  { value: "calm", label: "Calm" },
  { value: "driving", label: "Driving" },
  { value: "drill-sergeant", label: "Drill sergeant" },
];

export const DEFAULT_COACH_STYLE: CoachStyle = "calm";

const CALM: Record<CoachLineKind, readonly string[]> = {
  settle: [
    "Nice and smooth. Find your rhythm.",
    "Settle in. Stay relaxed.",
    "Good steady effort. Breathe.",
  ],
  push: [
    "Stay on it. You are doing the work.",
    "Hold this power. Stay strong.",
    "Dig in. Keep the pressure on.",
    "Firm and steady. Do not back off.",
  ],
  fierce: [
    "Go! Give it everything!",
    "This is the moment. Do not quit now!",
    "Fight for it! Push through!",
    "Hard now! You are stronger than this!",
  ],
  countdown: [
    "{n} seconds to go.",
    "{n} seconds left. Stay with it.",
    "Only {n} seconds. Hold on.",
  ],
  release: [
    "Done. Ease off and breathe.",
    "That is it. Spin it out.",
    "Well done. Recover now.",
  ],
  praise: ["Nice work.", "Looking good. Keep it up.", "Well ridden so far."],
};

const DRIVING: Record<CoachLineKind, readonly string[]> = {
  settle: [
    "Let's go. Build it steadily.",
    "Get into it. Smooth power.",
    "Eyes up. Find your drive.",
  ],
  push: [
    "Drive it! Keep the power on!",
    "Come on, push! Stay strong!",
    "Attack this! Hold your power!",
    "Keep pushing. This is where it counts!",
  ],
  fierce: [
    "Empty the tank! Go go go!",
    "Everything you have! Now!",
    "Don't you dare back off! Drive!",
    "Maximum effort! Break through!",
  ],
  countdown: [
    "{n} seconds! Drive to the line!",
    "{n} seconds left! Go!",
    "Just {n} seconds! Finish strong!",
  ],
  release: [
    "Crushed it! Ease off now.",
    "Strong work! Spin it easy.",
    "That was great. Recover.",
  ],
  praise: ["Strong ride.", "You are flying.", "Great work, keep rolling."],
};

const DRILL_SERGEANT: Record<CoachLineKind, readonly string[]> = {
  settle: [
    "Pedal, soldier. Get moving.",
    "Settle in. No slacking.",
    "Form up and spin. Steady.",
  ],
  push: [
    "Move it! No excuses!",
    "Legs up, soldier! Hold that power!",
    "I did not tell you to slow down!",
    "Pain is temporary. Keep pedalling!",
  ],
  fierce: [
    "Quitters do not finish! Go!",
    "Give me everything, now!",
    "Is that all you have? Push harder!",
    "On your feet in spirit! Fight!",
  ],
  countdown: [
    "{n} seconds, soldier! Hold the line!",
    "{n} seconds! Do not you dare stop!",
    "{n} more seconds! Move!",
  ],
  release: [
    "At ease, soldier. Spin it out.",
    "Dismissed. Breathe.",
    "Good. Recover. You earned it.",
  ],
  praise: ["Acceptable.", "Not bad, soldier.", "Keep it up. Do not slack."],
};

export const COACH_PHRASES: Record<
  CoachStyle,
  Record<CoachLineKind, readonly string[]>
> = {
  calm: CALM,
  driving: DRIVING,
  "drill-sergeant": DRILL_SERGEANT,
};

export function isCoachStyle(value: unknown): value is CoachStyle {
  return COACH_STYLES.some((s) => s.value === value);
}
