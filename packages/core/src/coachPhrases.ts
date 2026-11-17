export type CoachLineKind =
  | "settle"
  | "push"
  | "fierce"
  | "countdown"
  | "release"
  | "praise";

export const COACH_PHRASES: Record<CoachLineKind, readonly string[]> = {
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
