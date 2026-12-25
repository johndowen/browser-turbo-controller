import {
  dailyLoads,
  fitnessSeries,
  fitnessStart,
  heldPlanReason,
  type Library,
  localDay,
  phaseGoal,
  type RideSummary,
  type SeasonPlan,
  type StartingForm,
  type StoredWorkout,
  type SuggestionRide,
  seasonPhase,
  suggestRides,
  ZONES,
} from "@turbo/core";
import { riderSettings } from "./accountSettings.js";
import { readGoal } from "./ftpGoal.js";

const Z4_INDEX = 3;

const toSuggestionRide = (r: RideSummary): SuggestionRide => {
  const slices = r.powerGraph;
  const hardSlices = slices.filter((s) => s.zone >= Z4_INDEX).length;
  const counts = new Map<number, number>();
  for (const s of slices) counts.set(s.zone, (counts.get(s.zone) ?? 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  const zone = top ? ZONES[top[0]] : undefined;
  return {
    ...(zone ? { mainZone: zone.id } : {}),
    date: localDay(r.startedAt),
    name: r.name,
    load: r.load ?? 0,
    seconds: r.durationSeconds,
    z4plusShare: slices.length === 0 ? 0 : hardSlices / slices.length,
  };
};

function seasonInput(seasonPlan: SeasonPlan, today: string) {
  const goal = phaseGoal(seasonPlan, today);
  return {
    phase: seasonPhase(seasonPlan, today).phase,
    holdFitness: seasonPlan.holdFitness,
    ...(goal ? { peakGoal: goal.name } : {}),
  };
}

export function TodaySuggestions({
  today,
  rides,
  library,
  startingForm,
  accountForm,
  seasonPlan,
  weakZone,
  accountWorkouts,
  onRide,
}: {
  today: string;
  rides: readonly RideSummary[];
  library: Library;
  startingForm: StartingForm | null;
  accountForm?: number | undefined;
  seasonPlan?: SeasonPlan | null | undefined;
  weakZone?: string | undefined;
  accountWorkouts?: readonly StoredWorkout[] | undefined;
  onRide: ((plan: { name: string; text: string }) => void) | undefined;
}) {
  if (rides.some((r) => localDay(r.startedAt) === today)) return null;
  const ftp = riderSettings(library, {}).ftp;
  if (ftp === null)
    return (
      <p role="status" className="today-suggestions">
        Set an FTP to see ride suggestions for today.
      </p>
    );
  const series = fitnessSeries({
    loads: dailyLoads(rides),
    start: fitnessStart(startingForm),
    finalDay: today,
  });
  const form = accountForm ?? series[series.length - 1]?.form ?? 0;
  const input = {
    today,
    ftp,
    form,
    plans: library.plans,
    rides: rides.map(toSuggestionRide),
    library: accountWorkouts ?? library.workouts,
    outline: readGoal()?.outline ?? null,
    ...(seasonPlan ? seasonInput(seasonPlan, today) : {}),
    ...(weakZone ? { weakZone } : {}),
  };
  const suggestions = suggestRides(input);
  const held = heldPlanReason(input);
  const plan = library.plans.find((p) => p.date === today);
  const heldLine =
    held !== null && plan ? `${plan.name}, planned for today. ${held}` : null;
  if (suggestions.length === 0 && heldLine === null) return null;
  return (
    <section className="today-suggestions" aria-label="Suggestions for today">
      <h2>Suggested for today</h2>
      {suggestions.length > 0 && (
        <ul>
          {suggestions.map((s) => (
            <li key={s.name}>
              <button
                type="button"
                onClick={() => onRide?.({ name: s.name, text: s.text })}
              >
                <b>{s.name}</b> <span>Load {Math.round(s.load)}</span>
                <span>{s.reason}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {heldLine !== null && (
        <p className="today-suggestions-held">{heldLine}</p>
      )}
    </section>
  );
}
