import { calculate } from "./calc.js";
import { parseWorkout, planWorkout } from "./workout.js";

export interface StarterWorkout {
  readonly id: string;
  readonly name: string;
  readonly purpose: string;
  readonly text: string;
  readonly type: string;
}

export const STARTER_TYPES: Readonly<Record<string, string>> = Object.freeze({
  "Recovery Spin": "Z1",
  "Zone 2 Endurance": "Z2",
  "Long Endurance Ride": "Z2",
  "Progressive Endurance": "Z2",
  "Endurance Cadence Pick-ups": "Z2",
  "Endurance with Sprints": "Z2",
  "Fatigue Resistance": "Z2",
  "Tempo 2x20": "Z3",
  "Tempo 1x60": "Z3",
  "Sweet Spot 4x10": "SS",
  "Sweet Spot 3x15": "SS",
  "Sweet Spot 2x20": "SS",
  "Sweet Spot 2x30": "SS",
  "Over-Unders 3x12": "Z4",
  "Long Over-Unders": "Z4",
  "Sweet Spot Ladder": "SS",
  "Threshold 2x20": "Z4",
  "Threshold 3x10": "Z4",
  "Cruise Intervals": "Z4",
  "Threshold 1x30": "Z4",
  "Threshold Ladder": "Z4",
  "Threshold Surges": "Z4",
  "20-Minute FTP Test": "Z4",
  "Ramp Test": "Z4",
  "Norwegian 4x4": "Z5",
  "VO2max 5x5": "Z5",
  "VO2max 3x8": "Z5",
  "Billat 30/30": "Z5",
  "Rønnestad 30/15": "Z5",
  "40/20s": "Z5",
  "Tabata 20/10": "Z5",
  "15/15 Micro-Intervals": "Z5",
  "Descending Pyramid": "Z5",
  "1-Minute Repeats": "Z6",
  "Anaerobic Capacity": "Z6",
  "Sprint Repeats": "Z7",
  "Standing Starts": "Z7",
  "Neuromuscular Sprints": "Z7",
  "Pyramid Intervals": "Z6",
  "Race Surges": "Z6",
  "Crit Simulation": "Z6",
  "Breakaway Simulation": "Z4",
  "Low Cadence Strength": "Z3",
  "Big Gear Hill Repeats": "Z4",
  "High Cadence Drills": "Z2",
  "Single-Leg Drills": "Z2",
  "Climb Simulation": "Z4",
  "Seated-Standing Climbs": "Z4",
  "Pre-Race Openers": "Z7",
  "Taper Tune-Up": "Z4",
  "Recovery with Spin-ups": "Z1",
  "Tempo 3x15": "Z3",
  "Tempo with Surges": "Z3",
  "Sweet Spot Progression": "SS",
  "Threshold 4x8": "Z4",
  "VO2max 4x8": "Z5",
  "Fast-Start 4x4": "Z5",
  "45-Second Repeats": "Z6",
  "Torque 30s": "Z6",
  "Leg Speed Spin-ups": "Z7",
  "Big-Gear Jumps": "Z7",
  "Power Profile Test: Short": "Z6",
  "LT1 Intervals 3x20": "Z2",
  "LT1 Intervals 5x20": "Z2",
  "Zone 2 by Heart Rate": "Z2",
  "Aerobic Benchmark": "Z2",
});

const typeOf = (name: string): string => {
  const type = STARTER_TYPES[name];
  if (type === undefined)
    throw new Error(`Starter Workout ${name} has no intended type`);
  return type;
};

type Part = string;

const step = (duration: string, percent: number): Part =>
  `${duration} ${percent}%`;

const block = (label: string, ...steps: Part[]): string =>
  `${label}\n${steps.map((s) => `-${s}`).join("\n")}\n\n`;

const repeat = (label: string, count: number, ...steps: Part[]): string =>
  `${label}\n${count}x\n${steps.map((s) => `-${s}`).join("\n")}\n\n`;

const withRest = (
  label: string,
  count: number,
  work: Part,
  rest: Part | null,
): string => (rest ? repeat(label, count, work, rest) : block(label, work));

const sets = (label: string, count: number, work: Part, rest: Part): string =>
  repeat(label, count, work, rest);

const setsOf = (
  label: string,
  setCount: number,
  cycles: number,
  steps: Part[],
  between: Part,
): string =>
  Array.from({ length: setCount }, (_, i) =>
    repeat(`${label} ${i + 1}`, cycles, ...steps).concat(
      i < setCount - 1 ? block("Rest", between) : "",
    ),
  ).join("");

const warmUp = block("Warm-up", "10m ramp 45-65%");
const coolDown = block("Cool-down", "5m ramp 60-40%");
const gentleWarmUp = block("Warm-up", "5m ramp 40-50%");
const gentleCoolDown = block("Cool-down", "5m ramp 50-35%");

const slug = (name: string): string =>
  `starter-${name
    .toLowerCase()
    .replace(/ø/g, "o")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}`;

const make = (
  name: string,
  purpose: string,
  work: string,
  gentle = false,
): StarterWorkout => ({
  id: slug(name),
  name,
  type: typeOf(name),
  purpose,
  text: `${gentle ? gentleWarmUp : warmUp}${work}${gentle ? gentleCoolDown : coolDown}`,
});

const easy = (duration: string) => step(duration, 50);
const rampTest = Array.from({ length: 14 }, (_, i) => step("1m", 50 + i * 8));

const sprintCycle = [
  step("3m", 90),
  step("30s", 150),
  step("2m", 95),
  step("15s", 200),
  step("2m", 100),
  step("30s", 150),
  step("105s", 90),
];

export const STARTER_WORKOUTS: readonly StarterWorkout[] = Object.freeze(
  [
    make(
      "Recovery Spin",
      "Blood flow and recovery without training stress.",
      block("Easy spin", step("30m", 50)),
      true,
    ),
    make(
      "Zone 2 Endurance",
      "Builds the aerobic base.",
      block("Endurance", step("90m", 65)),
    ),
    make(
      "Long Endurance Ride",
      "Fat oxidation and more mitochondria.",
      block("Endurance", step("180m", 65)),
    ),
    make(
      "Progressive Endurance",
      "Aerobic base with pacing practice.",
      block(
        "Rising endurance",
        step("20m", 60),
        step("20m", 70),
        step("20m", 80),
      ),
    ),
    make(
      "Endurance Cadence Pick-ups",
      "Pedalling efficiency. In each 1 minute pick-up, spin at 100 to 110 rpm.",
      block("Endurance", step("10m", 65)) +
        repeat("Cadence pick-up", 6, step("1m", 65), step("4m", 65)) +
        block("Endurance", step("20m", 65)),
    ),
    make(
      "Endurance with Sprints",
      "Keeps neuromuscular snap during base.",
      repeat("Sprint", 6, step("10s", 200), step("9m50s", 65)),
    ),
    make(
      "Fatigue Resistance",
      "Holding power when tired.",
      block("Endurance", step("120m", 65)) +
        sets("Threshold", 2, step("15m", 98), easy("5m")),
    ),
    make(
      "Tempo 2x20",
      "Muscular endurance.",
      sets("Tempo", 2, step("20m", 83), easy("5m")),
    ),
    make(
      "Tempo 1x60",
      "Sustained aerobic power.",
      block("Tempo", step("60m", 83)),
    ),
    make(
      "Sweet Spot 4x10",
      "Raises FTP in little time.",
      sets("Sweet Spot", 4, step("10m", 91), easy("3m")),
    ),
    make(
      "Sweet Spot 3x15",
      "Raises FTP.",
      sets("Sweet Spot", 3, step("15m", 91), easy("4m")),
    ),
    make(
      "Sweet Spot 2x20",
      "Raises FTP.",
      sets("Sweet Spot", 2, step("20m", 91), easy("5m")),
    ),
    make(
      "Sweet Spot 2x30",
      "Long muscular endurance.",
      sets("Sweet Spot", 2, step("30m", 91), easy("5m")),
    ),
    make(
      "Over-Unders 3x12",
      "Lactate clearance.",
      setsOf(
        "Over-unders",
        3,
        4,
        [step("2m", 95), step("1m", 105)],
        easy("5m"),
      ),
    ),
    make(
      "Long Over-Unders",
      "Lactate clearance under load.",
      setsOf(
        "Over-unders",
        2,
        5,
        [step("3m", 95), step("1m", 105)],
        easy("5m"),
      ),
    ),
    make(
      "Sweet Spot Ladder",
      "Progressive load and pacing.",
      block("Sweet Spot 10", step("10m", 91)) +
        block("Rest", easy("5m")) +
        block("Sweet Spot 15", step("15m", 91)) +
        block("Rest", easy("5m")) +
        block("Sweet Spot 20", step("20m", 91)),
    ),
    make(
      "Threshold 2x20",
      "Raises FTP.",
      sets("Threshold", 2, step("20m", 98), easy("5m")),
    ),
    make(
      "Threshold 3x10",
      "Raises FTP and is easier to repeat.",
      sets("Threshold", 3, step("10m", 100), easy("5m")),
    ),
    make(
      "Cruise Intervals",
      "High threshold volume.",
      withRest("Cruise", 5, step("6m", 100), easy("1m")),
    ),
    make(
      "Threshold 1x30",
      "Race-pace endurance.",
      block("Threshold", step("30m", 98)),
    ),
    make(
      "Threshold Ladder",
      "Progressive threshold load.",
      block("Threshold 5", step("5m", 100)) +
        block("Rest", easy("5m")) +
        block("Threshold 10", step("10m", 100)) +
        block("Rest", easy("5m")) +
        block("Threshold 15", step("15m", 100)),
    ),
    make(
      "Threshold Surges",
      "Threshold with race surges.",
      setsOf(
        "Threshold",
        3,
        10,
        [step("45s", 100), step("15s", 120)],
        easy("5m"),
      ),
    ),
    make(
      "20-Minute FTP Test",
      "Ride the 20 minutes at your maximum steady effort, by feel. Your FTP is 95% of the 20-minute power.",
      block("Hard start", step("5m", 120)) + block("Test", step("20m", 100)),
    ),
    make(
      "Ramp Test",
      "A quick FTP estimate. Power rises about 20 W each minute: ride until you fail, then stop.",
      block("Ramp", ...rampTest),
    ),
    make(
      "Norwegian 4x4",
      "Stroke volume and VO2max. Aim for 90 to 95% of your maximum heart rate in each 4 minute effort.",
      sets("VO2max", 4, step("4m", 105), easy("3m")),
    ),
    make(
      "VO2max 5x5",
      "Raises the aerobic ceiling.",
      sets("VO2max", 5, step("5m", 113), easy("5m")),
    ),
    make(
      "VO2max 3x8",
      "Time near VO2max.",
      sets("VO2max", 3, step("8m", 108), easy("5m")),
    ),
    make(
      "Billat 30/30",
      "Long time at VO2max.",
      setsOf("Set", 2, 10, [step("30s", 120), step("30s", 50)], easy("5m")),
    ),
    make(
      "Rønnestad 30/15",
      "Researched VO2max builder.",
      setsOf("Set", 3, 13, [step("30s", 125), step("15s", 50)], easy("3m")),
    ),
    make(
      "40/20s",
      "VO2max and repeatability.",
      setsOf("Set", 3, 8, [step("40s", 120), step("20s", 50)], easy("5m")),
    ),
    make(
      "Tabata 20/10",
      "Anaerobic and aerobic stress.",
      repeat("Tabata", 8, step("20s", 200), step("10s", 50)),
    ),
    make(
      "15/15 Micro-Intervals",
      "VO2max with low fatigue.",
      setsOf("Set", 3, 10, [step("15s", 130), step("15s", 50)], easy("5m")),
    ),
    make(
      "Descending Pyramid",
      "Hard efforts that stay mentally manageable.",
      [5, 4, 3, 2, 1]
        .map((m, i, all) =>
          block(`Effort ${m} min`, step(`${m}m`, 120)).concat(
            i < all.length - 1 ? block("Rest", easy("2m")) : "",
          ),
        )
        .join(""),
    ),
    make(
      "1-Minute Repeats",
      "Punch and VO2max.",
      withRest("Repeat", 10, step("1m", 125), easy("1m")),
    ),
    make(
      "Anaerobic Capacity",
      "Lactate tolerance.",
      sets("Anaerobic", 8, step("1m", 150), easy("4m")),
    ),
    make(
      "Sprint Repeats",
      "Peak power.",
      sets("Sprint", 8, step("15s", 200), easy("4m")),
    ),
    make(
      "Standing Starts",
      "Acceleration and torque. Start each 10 second effort from 5 km/h in a big gear.",
      sets("Standing start", 6, step("10s", 200), easy("3m")),
    ),
    make(
      "Neuromuscular Sprints",
      "Recruitment and top speed.",
      sets("Sprint", 6, step("6s", 200), easy("3m")),
    ),
    make(
      "Pyramid Intervals",
      "Mixed intensity.",
      [1, 2, 3, 4, 3, 2, 1]
        .map((m, i, all) =>
          block(`Effort ${m} min`, step(`${m}m`, 113)).concat(
            i < all.length - 1 ? block("Rest", easy("2m")) : "",
          ),
        )
        .join(""),
    ),
    make(
      "Race Surges",
      "Attacking and recovering.",
      repeat("Surge", 10, step("30s", 150), step("30s", 60)),
    ),
    make(
      "Crit Simulation",
      "Criterium fitness.",
      repeat("Crit lap", 6, ...sprintCycle),
    ),
    make(
      "Breakaway Simulation",
      "A solo effort on tired legs.",
      block("Tempo", step("20m", 83)) + block("Breakaway", step("10m", 105)),
    ),
    make(
      "Low Cadence Strength",
      "Muscular force. Hold 50 to 60 rpm in each effort.",
      sets("Strength", 5, step("6m", 85), easy("3m")),
    ),
    make(
      "Big Gear Hill Repeats",
      "Climbing strength. Stay seated at 55 rpm in each effort.",
      sets("Hill", 6, step("3m", 100), easy("3m")),
    ),
    make(
      "High Cadence Drills",
      "Pedalling economy. Spin at 110 to 120 rpm in each minute.",
      sets("Drill", 5, step("1m", 65), easy("3m")),
    ),
    make(
      "Single-Leg Drills",
      "Pedal smoothness. In each 2 minute effort, ride 1 minute with each leg.",
      sets("Single-leg", 6, step("2m", 60), easy("2m")),
    ),
    make(
      "Climb Simulation",
      "Sustained climbing. Hold 70 to 80 rpm in each effort.",
      sets("Climb", 3, step("15m", 93), easy("5m")),
    ),
    make(
      "Seated-Standing Climbs",
      "Climbing position changes. In each effort, alternate 1 minute standing and 2 minutes seated.",
      sets("Climb", 4, step("8m", 98), easy("4m")),
    ),
    make(
      "Pre-Race Openers",
      "Wakes the legs before an event.",
      sets("Opener", 3, step("30s", 110), easy("2m")) +
        sets("Sprint", 2, step("15s", 200), easy("2m")),
    ),
    make(
      "Taper Tune-Up",
      "Keeps sharpness in a taper.",
      sets("Effort", 3, step("3m", 100), easy("3m")) +
        sets("Sprint", 3, step("10s", 200), easy("2m")),
    ),
    make(
      "Recovery with Spin-ups",
      "Active recovery with four short spin-ups to keep the legs fresh without training stress.",
      block(
        "Easy spin",
        ...[0, 1, 2, 3].flatMap(() => [step("350s", 50), step("10s", 55)]),
        step("6m", 50),
      ),
      true,
    ),
    make(
      "Tempo 3x15",
      "Three 15 minute tempo efforts that build steady aerobic strength.",
      sets("Tempo", 3, step("15m", 83), step("5m", 55)),
    ),
    make(
      "Tempo with Surges",
      "Forty minutes of tempo with a 15 second surge every 5 minutes to practise changes of pace.",
      repeat("Tempo and surge", 8, step("285s", 80), step("15s", 130)),
    ),
    make(
      "Sweet Spot Progression",
      "Four 12 minute efforts that rise from 88 to 94 percent to build sweet spot endurance.",
      block(
        "Sweet spot",
        step("12m", 88),
        step("4m", 55),
        step("12m", 90),
        step("4m", 55),
        step("12m", 92),
        step("4m", 55),
        step("12m", 94),
      ),
    ),
    make(
      "Threshold 4x8",
      "Four 8 minute efforts at threshold to raise sustainable power.",
      sets("Threshold", 4, step("8m", 100), step("3m", 55)),
    ),
    make(
      "VO2max 4x8",
      "Four 8 minute efforts just above threshold to build VO2max.",
      sets("VO2max", 4, step("8m", 108), easy("4m")),
    ),
    make(
      "Fast-Start 4x4",
      "Four efforts that open with a 30 second surge, then settle at VO2max power.",
      [1, 2, 3, 4]
        .map((n) =>
          block(`Effort ${n}`, step("30s", 150), step("210s", 108)).concat(
            n < 4 ? block("Rest", easy("3m")) : "",
          ),
        )
        .join(""),
    ),
    make(
      "45-Second Repeats",
      "Six hard 45 second efforts for anaerobic power.",
      sets("Repeat", 6, step("45s", 130), easy("5m")),
    ),
    make(
      "Torque 30s",
      "Muscular force. Ride each 30 second effort at 60–70 rpm in a big gear.",
      sets("Torque", 5, step("30s", 150), easy("4m")),
    ),
    make(
      "Leg Speed Spin-ups",
      "Pedalling speed. Spin up to 130 rpm or more for each 10 second effort.",
      sets("Spin-up", 8, step("10s", 150), easy("3m")),
    ),
    make(
      "Big-Gear Jumps",
      "Explosive power. Jump from below 50 rpm in a big gear for each 8 second effort.",
      sets("Jump", 6, step("8s", 200), easy("4m")),
    ),
    make(
      "Power Profile Test: Short",
      "Finds your best power as hard as possible for 5-second, 1-minute and 5-minute efforts. Ride it before a 20-Minute FTP Test.",
      block(
        "Power profile",
        step("5m", 65),
        step("5s", 200),
        step("3m", 50),
        step("5s", 200),
        step("8m", 50),
        step("1m", 150),
        step("10m", 50),
        step("5m", 115),
      ),
    ),
    make(
      "LT1 Intervals 3x20",
      "Long LT1 intervals, as Norwegian pros ride them. LT1 is estimated at 86 to 89% of Threshold Heart Rate.",
      repeat("LT1", 3, "20m 86-89% LTHR", easy("5m")),
    ),
    make(
      "LT1 Intervals 5x20",
      "A long session of LT1 intervals, as Norwegian pros ride them. LT1 is estimated at 86 to 89% of Threshold Heart Rate.",
      repeat("LT1", 5, "20m 86-89% LTHR", easy("5m")),
    ),
    make(
      "Zone 2 by Heart Rate",
      "Builds the aerobic base with the Turbo holding heart-rate Zone 2, the polarised-training staple of Seiler and San Millán.",
      block("Zone 2", "60m Z2 HR"),
    ),
    make(
      "Aerobic Benchmark",
      "Ride it every four weeks at the same heart rate: more watts than last time means a fitter aerobic engine.",
      block("Benchmark", "30m Z2 HR"),
    ),
  ].map((w) => Object.freeze(w)),
);

export function findStarterWorkout(id: string): StarterWorkout | undefined {
  return STARTER_WORKOUTS.find((w) => w.id === id);
}

const REFERENCE_FTP = 100;

export interface StarterSummary {
  readonly durationSeconds: number;
  readonly load: number;
}

export function summariseStarter(starter: StarterWorkout): StarterSummary {
  const parsed = parseWorkout(starter.text);
  if (!parsed.ok)
    throw new Error(`Starter Workout ${starter.id} does not parse`);
  const plan = planWorkout(parsed.workout, REFERENCE_FTP);
  const stats = calculate(plan.watts ?? [], REFERENCE_FTP);
  return { durationSeconds: plan.durationSeconds, load: stats?.load ?? 0 };
}
