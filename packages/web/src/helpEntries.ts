/** Where a Help entry takes the Rider. */
export type HelpTarget = "workouts" | "calendar" | "connections";

export interface HelpEntry {
  readonly question: string;
  readonly answer: string;
  readonly action: string;
  readonly target: HelpTarget;
}

/** The how-do-I questions, in the Rider's words. */
export const HELP_ENTRIES: readonly HelpEntry[] = [
  {
    question: "How do I create a Workout?",
    answer:
      "Open Workouts, choose New Workout, then start from a Starter Workout, a Pattern or Blank.",
    action: "Go to Workouts",
    target: "workouts",
  },
  {
    question: "How do I find a Workout?",
    answer:
      "The Workouts grid shows Starter Workouts and your own. Filter by Source or search by name.",
    action: "Go to Workouts",
    target: "workouts",
  },
  {
    question: "How do I connect a Turbo?",
    answer:
      "Pick a Workout and press Ride. You pair your Turbo on the Ride screen.",
    action: "Pick a Workout",
    target: "workouts",
  },
  {
    question: "How do I get a Ride to intervals.icu?",
    answer:
      "Save your intervals.icu details under Connections. Then Upload sends the Rides you finish.",
    action: "Open Connections",
    target: "connections",
  },
  {
    question: "How do I use the Calendar?",
    answer:
      "The Calendar shows your Rides by week, with your Load and Fitness, Fatigue and Form.",
    action: "Go to Calendar",
    target: "calendar",
  },
  {
    question: "How do I plan ahead?",
    answer:
      "Tap a future day on the Calendar and choose a Workout. A Ride replaces that day's plan.",
    action: "Go to Calendar",
    target: "calendar",
  },
];
