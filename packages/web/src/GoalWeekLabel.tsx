import { readGoal } from "./ftpGoal.js";

export function GoalWeekLabel({ weekStart }: { weekStart: string }) {
  const week = readGoal()?.outline.find((w) => w.start === weekStart);
  if (!week) return null;
  return (
    <span className="calendar-week-goal">
      Goal week {week.week}: target load {Math.round(week.targetLoad)} ·{" "}
      {week.emphasis}
    </span>
  );
}
