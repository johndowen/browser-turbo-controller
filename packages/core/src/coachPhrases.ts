export type CoachStyle = "encouraging" | "aggressive";

export const COACH_STYLES: readonly {
  readonly value: CoachStyle;
  readonly label: string;
}[] = [
  { value: "encouraging", label: "Encouraging" },
  { value: "aggressive", label: "Aggressive" },
];

export const DEFAULT_COACH_STYLE: CoachStyle = "encouraging";

export type CoachLineKind =
  | "cadenceLow"
  | "cadenceVeryLow"
  | "cadenceHigh"
  | "cadenceGood"
  | "heartZoneFour"
  | "heartZoneFive"
  | "heartAtThreshold"
  | "heartOverThreshold"
  | "heartDrift"
  | "powerBelow"
  | "onTarget"
  | "zoneEndurance"
  | "zoneTempo"
  | "zoneSweetSpot"
  | "zoneThreshold"
  | "zoneVo2"
  | "lockedIn"
  | "together"
  | "togetherFading"
  | "lastMinute"
  | "lastThirty"
  | "lastTen"
  | "lastFive"
  | "sessionStart"
  | "sessionHalfway"
  | "sessionSecondHalf"
  | "sessionLast"
  | "sessionWeaker"
  | "headsUp"
  | "release"
  | "releaseHeart"
  | "releaseCadence"
  | "praise";

interface Lines {
  readonly encouraging: readonly string[];
  readonly aggressive: readonly string[];
}

const SHUT_UP = "Shut up, legs!";
const SHUT_UP_ORDER = "Shut up, legs! Do what I tell you!";

export const COACH_LINES: Record<CoachLineKind, Lines> = {
  cadenceLow: {
    encouraging: [
      "Your cadence is dropping below 70. Crank it back up, you've got this.",
      "Smooth circles, your cadence is fading. Stay tall and keep it turning.",
    ],
    aggressive: [
      "Cadence under 70! Spin those legs up, now!",
      "Your cadence is dropping, you need to keep pushing! Allez, allez, allez!",
      "Your cadence just fell off a cliff. Fix it. Now.",
    ],
  },
  cadenceVeryLow: {
    encouraging: ["You're grinding below 60 rpm. Shift down and spin it up."],
    aggressive: ["Under 60 rpm? Stop mashing the pedals! Spin!"],
  },
  cadenceHigh: {
    encouraging: [],
    aggressive: [
      "Cadence over 110, you're bouncing! Settle it down and drive.",
    ],
  },
  cadenceGood: {
    encouraging: [
      "Cadence is back above 70. That's the rhythm, hold it there.",
      "Lovely cadence, right in the groove. Keep those legs turning.",
    ],
    aggressive: [],
  },
  heartZoneFour: {
    encouraging: [
      "You're in heart rate zone four. Breathe deep and stay with it.",
    ],
    aggressive: [],
  },
  heartZoneFive: {
    encouraging: [],
    aggressive: [
      "Heart rate zone five and you're still here. Don't you dare back off!",
      "Heart's pounding, legs are burning. Good, that's the point. Push!",
    ],
  },
  heartAtThreshold: {
    encouraging: [
      "Your heart rate is at threshold. Keep it here, long breaths, drop your shoulders.",
    ],
    aggressive: [],
  },
  heartOverThreshold: {
    encouraging: [],
    aggressive: [
      "Heart rate over threshold? This is where it counts. Hold the power!",
    ],
  },
  heartDrift: {
    encouraging: [
      "Your heart rate has drifted up on this last interval. Don't give up when the going gets tough.",
      "I can see your heart rate creeping up. That's the work doing its job. Stay strong.",
      "It never gets easier, you just go faster. Go!",
      "Courage! Allez, courage!",
    ],
    aggressive: [
      "Heart rate's climbing, so what? Suffer through it!",
      "Heart rate drift is just your body asking you to quit. Tell it no!",
    ],
  },
  powerBelow: {
    encouraging: [
      "You're a little under target. Bring it back up, you can do it.",
      "You've slipped out of the zone. Dig a bit deeper and get back in.",
      "Power's fading. Chest up, breathe, and push it back.",
      "Nearly there, a few more watts and you're back on target.",
      "You've dipped, that's fine. Reset and go again.",
    ],
    aggressive: [
      "Power's sagging! Get back on target!",
      "You're below target power. Find those watts!",
      "Don't let it slip. I'm watching your power and it's dropping!",
      "Soft legs! Get back on target now!",
      "That's not the number. Fix it!",
      SHUT_UP,
    ],
  },
  onTarget: {
    encouraging: ["Right on target. Perfect, hold it."],
    aggressive: [
      "That's it! Right where you need to be. Don't you dare ease off!",
      "Locked in! Now stay there!",
    ],
  },
  zoneEndurance: {
    encouraging: [
      "Ride lots. So ride!",
      "Ride a bike. Ride a bike. Ride a bike.",
    ],
    aggressive: [],
  },
  zoneTempo: {
    encouraging: ["Tempo zone. Strong and smooth, you make this look easy."],
    aggressive: [],
  },
  zoneSweetSpot: {
    encouraging: [
      "You're in your sweet spot zone. Strong and steady, keep it going.",
    ],
    aggressive: [],
  },
  zoneThreshold: {
    encouraging: [
      "You're in your threshold zone. This is going to be tough but manageable. Stay smooth.",
    ],
    aggressive: [],
  },
  zoneVo2: {
    encouraging: [],
    aggressive: ["You're in your VO2 zone. It's going to hurt. Embrace it!"],
  },
  lockedIn: {
    encouraging: [
      "Power, cadence and heart rate all locked in. You're riding beautifully.",
      "Heart rate stable, power solid. That's a well-paced effort.",
      "Everything's trending the right way. Stay with me.",
      "Great riding. Your numbers are right where they should be.",
    ],
    aggressive: ["Steady power, steady cadence. Own it!"],
  },
  together: {
    encouraging: [
      "I can see you're hurting, and you're still holding the power. That's tough.",
      "You're working hard and it's showing. Keep your breathing steady.",
      "This is where you get stronger. Stay with it.",
    ],
    aggressive: [
      "Power's up, cadence is up, heart rate is up. That's a proper effort. Keep it there!",
      "Your legs are screaming. Good. Make them scream louder!",
      "Everything's burning. So what! Keep the power on!",
    ],
  },
  togetherFading: {
    encouraging: [],
    aggressive: [
      "Your power just dropped and your heart rate's still climbing. Wake up!",
      "Heart rate's up, power's down. That's fatigue talking. Don't listen!",
    ],
  },
  lastMinute: {
    encouraging: [
      "One minute to go. Dig deep, you can do this.",
      "Last minute. You're stronger than you think.",
      "Sixty seconds and it's over. Stay on it.",
      "One minute, hold your power. You've done the hard part.",
      "One more minute. Breathe, and keep turning.",
    ],
    aggressive: [
      "Sixty seconds! Empty the tank!",
      "One minute left. No excuses!",
      "A minute is nothing! Hurt now, rest later!",
      "Sixty seconds! Don't you dare quit now!",
      "Last minute. Leave nothing behind!",
      SHUT_UP,
    ],
  },
  lastThirty: {
    encouraging: [
      "Thirty seconds to go. Finish strong.",
      "Half a minute. You're almost there.",
      "Thirty seconds, hold on. It's nearly over.",
      "Stay with it, just thirty seconds.",
      "Thirty seconds, you're doing brilliantly.",
    ],
    aggressive: [
      "Thirty seconds! Go, go, go!",
      "Thirty seconds, everything you've got! Allez, allez, allez!",
      "Thirty seconds left. Don't you dare back off!",
      "Dig deeper! Half a minute and it's done!",
      "Thirty seconds. Hurt it!",
      "Forza! Forza!",
      "Vamos! Vamos!",
    ],
  },
  lastTen: {
    encouraging: [
      "Ten seconds. Finish it, you've earned it.",
      "Almost there. Ten seconds.",
      "Last few seconds. Strong to the line.",
    ],
    aggressive: [
      "Ten seconds! Sprint it out!",
      "Ten, nine, eight. Go! Everything now!",
      "Ten seconds. Empty it all out!",
      "Finish it! Don't stop until I say so!",
      "Hup, hup, hup!",
    ],
  },
  lastFive: {
    encouraging: [
      "Five seconds. Hold on, hold on.",
      "Three, two, one. Done. Brilliant effort.",
    ],
    aggressive: ["Five, four, three, two, one. Give it all!"],
  },
  sessionStart: {
    encouraging: ["You're into the work now. Settle in and stay smooth."],
    aggressive: ["New interval. Make it count!"],
  },
  sessionHalfway: {
    encouraging: ["Halfway through the session. Great work so far."],
    aggressive: [],
  },
  sessionSecondHalf: {
    encouraging: [
      "Second half of the session, and you're holding your numbers well.",
      "Only a few left. Keep going.",
    ],
    aggressive: ["Not done yet. Don't you dare skip one!"],
  },
  sessionLast: {
    encouraging: ["Final one. You're nearly home."],
    aggressive: [
      "Last interval! Leave everything out there!",
      "Last one! No holding back!",
    ],
  },
  sessionWeaker: {
    encouraging: [],
    aggressive: [
      "This interval's weaker than the last one. Match it or beat it!",
    ],
  },
  headsUp: {
    encouraging: [
      "Next interval in ten seconds. Get ready.",
      "Big effort ahead. You're ready for it.",
    ],
    aggressive: [
      "Interval starting! Hit it hard!",
      "Ten seconds! Shake it out and get ready to go!",
      "Here it comes. Don't flinch!",
    ],
  },
  release: {
    encouraging: [
      "Done. Brilliant effort. Ease off and breathe.",
      "That was a strong one. Well done, recover now.",
      "Chapeau!",
    ],
    aggressive: ["That's how it's done! Now spin it out."],
  },
  releaseHeart: {
    encouraging: [
      "Your heart rate is coming back down, nice recovery. Be ready for the next one.",
    ],
    aggressive: ["Crushed it! Heart rate down, breathe, we go again soon."],
  },
  releaseCadence: {
    encouraging: [
      "Cadence and power were strong that interval. Take a sip and recover.",
    ],
    aggressive: [],
  },
  praise: {
    encouraging: [
      "Ride lots. So ride!",
      "Ride a bike. Ride a bike. Ride a bike.",
      "Chapeau!",
    ],
    aggressive: ["Chapeau!", "Ride lots. So ride!"],
  },
};

export const COACH_QUOTES: Partial<Record<CoachLineKind, Lines>> = {
  cadenceLow: { encouraging: [], aggressive: [SHUT_UP_ORDER] },
  powerBelow: { encouraging: [], aggressive: [SHUT_UP_ORDER] },
  heartDrift: { encouraging: [], aggressive: [] },
  onTarget: {
    encouraging: [],
    aggressive: ["As long as I breathe, I attack. Now attack!", "Harden up!"],
  },
  lastMinute: { encouraging: [], aggressive: [SHUT_UP_ORDER] },
  sessionStart: {
    encouraging: [],
    aggressive: ["Races are won by those who can suffer the most!"],
  },
  zoneTempo: {
    encouraging: ["Don't buy upgrades, ride up grades!"],
    aggressive: [],
  },
};

const other = (style: CoachStyle): CoachStyle =>
  style === "encouraging" ? "aggressive" : "encouraging";

function poolOf(
  lines: Lines,
  quotes: Lines | undefined,
  style: CoachStyle,
  withQuotes: boolean,
): readonly string[] {
  const from = (s: CoachStyle) => [
    ...lines[s],
    ...(withQuotes ? (quotes?.[s] ?? []) : []),
  ];
  const own = from(style);
  return own.length > 0 ? own : from(other(style));
}

export function coachPool(
  kind: CoachLineKind,
  style: CoachStyle,
  withQuotes: boolean,
): readonly string[] {
  return poolOf(COACH_LINES[kind], COACH_QUOTES[kind], style, withQuotes);
}

export const COACH_PHRASES: Record<CoachStyle, readonly string[]> = {
  encouraging: allLines("encouraging"),
  aggressive: allLines("aggressive"),
};

function allLines(style: CoachStyle): readonly string[] {
  const texts = new Set<string>();
  const quotes = new Map(Object.entries(COACH_QUOTES));
  for (const [kind, lines] of Object.entries(COACH_LINES))
    for (const line of poolOf(lines, quotes.get(kind), style, true))
      texts.add(line);
  return [...texts];
}

const OLD_STYLES: Record<string, CoachStyle> = {
  calm: "encouraging",
  driving: "aggressive",
  "drill-sergeant": "aggressive",
};

export function isCoachStyle(value: unknown): value is CoachStyle {
  return COACH_STYLES.some((s) => s.value === value);
}

export function coachStyleFrom(value: unknown): CoachStyle {
  if (isCoachStyle(value)) return value;
  if (typeof value === "string" && value in OLD_STYLES)
    return OLD_STYLES[value] ?? DEFAULT_COACH_STYLE;
  return DEFAULT_COACH_STYLE;
}
