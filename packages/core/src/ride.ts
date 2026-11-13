// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// biome-ignore-all lint/suspicious/noAssignInExpressions: existing compact style; rewriting risks behaviour change, separate cleanup
import type { Device, Reading, Turbo } from "./device.js";
import {
  DEFAULT_RIDER_WEIGHT,
  type SpeedModel,
  speedModel,
  virtualSpeed,
} from "./virtualSpeed.js";
import {
  type Plan,
  parseWorkout,
  planWorkout,
  type WorkoutStep,
} from "./workout.js";

export const LOW_DEFAULT_WATTS = 50;
export const PEDAL_THRESHOLD_WATTS = 20;
export const MAX_INTENSITY_ADJUSTMENT = 25;
const SAMPLE_MS = 1000;
const round = (value: number, places: number) =>
  Math.round(value * 10 ** places) / 10 ** places;

export type PauseReason = "rider" | "turbo-disconnected" | "crash-recovery";

export type RideEvent =
  | {
      readonly type: "ride-start";
      readonly ts: number;
      readonly name: string;
      readonly text: string;
      readonly ftp: number;
      readonly steps: readonly WorkoutStep[];
      readonly heartRateStrap: boolean;
      readonly powerMeter?: boolean;
      readonly speedModel?: SpeedModel;
    }
  | { readonly type: "pedal"; readonly ts: number }
  | {
      readonly type: "sample";
      readonly ts: number;
      readonly power: number;
      readonly heartRate: number | null;
      readonly cadence: number | null;
      readonly target: number;
      readonly adjustment: number;
      readonly speed?: number;
      readonly distance?: number;
    }
  | {
      readonly type: "pause";
      readonly ts: number;
      readonly reason: PauseReason;
    }
  | { readonly type: "resume"; readonly ts: number }
  | { readonly type: "adjust"; readonly ts: number; readonly delta: number }
  | { readonly type: "skip"; readonly ts: number }
  | { readonly type: "lap"; readonly ts: number }
  | { readonly type: "turbo-drop"; readonly ts: number }
  | { readonly type: "turbo-return"; readonly ts: number }
  | { readonly type: "heart-rate-drop"; readonly ts: number }
  | { readonly type: "heart-rate-return"; readonly ts: number }
  | { readonly type: "finish"; readonly ts: number }
  | { readonly type: "crash-recovery"; readonly ts: number };

export type RidePhase =
  | "waiting"
  | "riding"
  | "paused"
  | "cooldown"
  | "finished";

export interface RideSample {
  readonly ts: number;
  readonly workoutSecond: number;
  readonly power: number;
  readonly heartRate: number | null;
  readonly cadence: number | null;
  readonly target: number;
  readonly adjustment: number;
  readonly speed: number | null;
  readonly distance: number | null;
}

export interface Lap {
  readonly kind: "step" | "manual" | "cooldown";
  readonly stepIndex: number | null;
  readonly startSecond: number;
  readonly endSecond: number | null;
  readonly firstSample: number;
  readonly sampleCount: number;
  readonly skipped: boolean;
}

export interface Gap {
  readonly from: number;
  readonly to: number | null;
  readonly reason: PauseReason;
  readonly workoutSecond: number;
  readonly recoveredAt?: number;
}

export type ConnectionState = "connected" | "dropped" | "none";

export interface RideState {
  readonly name: string;
  readonly text: string;
  readonly ftp: number;
  readonly speedModel: SpeedModel | null;
  readonly distance: number;
  readonly plan: Plan;
  readonly phase: RidePhase;
  readonly pauseReason: PauseReason | null;
  readonly workoutSeconds: number;
  readonly cooldownSeconds: number;
  readonly pedalled: boolean;
  readonly adjustment: number;
  readonly turbo: ConnectionState;
  readonly heartRate: ConnectionState;
  readonly samples: readonly RideSample[];
  readonly laps: readonly Lap[];
  readonly pauses: readonly Gap[];
  readonly lastTs: number;
  readonly nextSampleAt: number | null;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
type State = Mutable<Omit<RideState, "samples" | "laps" | "pauses">> & {
  samples: RideSample[];
  laps: Mutable<Lap>[];
  pauses: Mutable<Gap>[];
};

function openLap(s: State, kind: Lap["kind"], stepIndex: number | null): void {
  s.laps.push({
    kind,
    stepIndex,
    startSecond: s.workoutSeconds + s.cooldownSeconds,
    endSecond: null,
    firstSample: s.samples.length,
    sampleCount: 0,
    skipped: false,
  });
}

function closeLap(s: State, skipped = false): void {
  const lap = s.laps[s.laps.length - 1];
  if (!lap || lap.endSecond !== null) return;
  lap.endSecond = s.workoutSeconds + s.cooldownSeconds;
  if (skipped) lap.skipped = true;
}

function enterCooldown(s: State): void {
  closeLap(s);
  s.workoutSeconds = s.plan.durationSeconds;
  openLap(s, "cooldown", null);
  s.phase = "cooldown";
}

const currentStep = (s: RideState) =>
  s.plan.stepAt[Math.min(s.workoutSeconds, s.plan.durationSeconds - 1)]!;

function begin(event: Extract<RideEvent, { type: "ride-start" }>): State {
  const s: State = {
    name: event.name,
    text: event.text,
    ftp: event.ftp,
    speedModel: event.speedModel ?? null,
    distance: 0,
    plan: planWorkout({ steps: event.steps }, event.ftp),
    phase: "waiting",
    pauseReason: null,
    workoutSeconds: 0,
    cooldownSeconds: 0,
    pedalled: false,
    adjustment: 0,
    turbo: "connected",
    heartRate: event.heartRateStrap ? "connected" : "none",
    samples: [],
    laps: [],
    pauses: [],
    lastTs: event.ts,
    nextSampleAt: null,
  };
  openLap(s, "step", 0);
  return s;
}

function apply(s: State, event: RideEvent): void {
  switch (event.type) {
    case "ride-start":
      throw new Error("A Ride File has only one ride-start, on its first line");
    case "pedal":
      s.phase = "riding";
      s.pedalled = true;
      s.nextSampleAt = event.ts + SAMPLE_MS;
      break;
    case "sample": {
      if (s.phase !== "riding" && s.phase !== "cooldown") break;
      const lap = () => s.laps[s.laps.length - 1]!;
      if (s.phase === "riding") {
        const step = currentStep(s);
        if (lap().stepIndex !== step) {
          closeLap(s);
          openLap(s, "step", step);
        }
      }
      const { ts, power, heartRate, cadence, target, adjustment } = event;
      const speed = event.speed ?? null;
      const distance = event.distance ?? null;
      if (distance !== null) s.distance = distance;
      s.samples.push({
        ts,
        workoutSecond: s.workoutSeconds + s.cooldownSeconds,
        power,
        heartRate,
        cadence,
        target,
        adjustment,
        speed,
        distance,
      });
      lap().sampleCount++;
      if (s.phase === "cooldown") s.cooldownSeconds++;
      else if (++s.workoutSeconds >= s.plan.durationSeconds) enterCooldown(s);
      s.nextSampleAt = ts + SAMPLE_MS;
      break;
    }
    case "pause":
      s.phase = "paused";
      s.pauseReason = event.reason;
      s.nextSampleAt = null;
      s.pauses.push({
        from: event.ts,
        to: null,
        reason: event.reason,
        workoutSecond: s.workoutSeconds + s.cooldownSeconds,
      });
      break;
    case "resume": {
      const gap = s.pauses[s.pauses.length - 1];
      if (gap && gap.to === null) gap.to = event.ts;
      s.phase = !s.pedalled
        ? "waiting"
        : s.workoutSeconds >= s.plan.durationSeconds
          ? "cooldown"
          : "riding";
      s.pauseReason = null;
      s.nextSampleAt = s.phase === "waiting" ? null : event.ts + SAMPLE_MS;
      break;
    }
    case "adjust":
      s.adjustment += event.delta;
      break;
    case "skip": {
      const next = currentStep(s) + 1;
      closeLap(s, true);
      const nextStep = s.plan.steps[next];
      if (!nextStep) {
        enterCooldown(s);
      } else {
        s.workoutSeconds = nextStep.startSeconds;
        openLap(s, "step", next);
      }
      break;
    }
    case "lap":
      closeLap(s);
      openLap(s, "manual", currentStep(s));
      break;
    case "turbo-drop":
      s.turbo = "dropped";
      break;
    case "turbo-return":
      s.turbo = "connected";
      break;
    case "heart-rate-drop":
      s.heartRate = "dropped";
      break;
    case "heart-rate-return":
      s.heartRate = "connected";
      break;
    case "finish":
      closeLap(s);
      s.phase = "finished";
      s.nextSampleAt = null;
      break;
    case "crash-recovery": {
      const open = s.pauses[s.pauses.length - 1];
      if (open && open.to === null) open.to = s.lastTs;
      s.pauses.push({
        from: s.lastTs,
        to: null,
        reason: "crash-recovery",
        workoutSecond: s.workoutSeconds + s.cooldownSeconds,
        recoveredAt: event.ts,
      });
      s.phase = "paused";
      s.pauseReason = "crash-recovery";
      s.nextSampleAt = null;
      if (s.turbo !== "none") s.turbo = "dropped";
      if (s.heartRate !== "none") s.heartRate = "dropped";
      break;
    }
  }
  s.lastTs = event.ts;
}

function foldEvents(events: readonly RideEvent[]): State {
  const [first, ...rest] = events;
  if (first?.type !== "ride-start")
    throw new Error("A Ride File starts with a ride-start line");
  const s = begin(first);
  for (const event of rest) apply(s, event);
  return s;
}

const parseLines = (lines: readonly string[]) =>
  lines.filter((l) => l.trim() !== "").map((l) => JSON.parse(l) as RideEvent);

export function foldRideFile(lines: readonly string[]): RideState {
  return foldEvents(parseLines(lines));
}

export function targetPower(s: RideState): number {
  if (s.phase !== "riding") return LOW_DEFAULT_WATTS;
  const planned =
    s.plan.watts![Math.min(s.workoutSeconds, s.plan.durationSeconds - 1)]!;
  return Math.round(planned * (1 + s.adjustment / 100));
}

export interface RideFile {
  append(line: string): void;
  lines(): readonly string[];
  clear(): void;
}

export function memoryRideFile(initial: readonly string[] = []): RideFile {
  let lines = [...initial];
  return {
    append: (line) => void lines.push(line),
    lines: () => lines,
    clear: () => void (lines = []),
  };
}

export interface Clock {
  now(): number;
}

export type ActionResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string };

export type StartResult =
  | { readonly ok: true; readonly ride: Ride }
  | { readonly ok: false; readonly message: string };

export interface RecoverOptions {
  readonly file: RideFile;
  readonly clock: Clock;
}

export interface RideOptions {
  readonly name: string;
  readonly text: string;
  readonly ftp: number | null;
  readonly turbo: Turbo;
  readonly heartRateStrap: Device | null;
  readonly powerMeter?: Device | null;
  readonly riderWeight?: number;
  readonly clock: Clock;
  readonly file: RideFile;
}

const OK: ActionResult = { ok: true };
const refuse = (message: string): ActionResult => ({ ok: false, message });

export class Ride {
  private discarded = false;
  private lastSent: number | null = null;
  private turbo: Turbo | null = null;
  private strap: Device | null = null;
  private meter: Device | null = null;
  private unsubscribeTurbo: (() => void) | null = null;
  private unsubscribeStrap: (() => void) | null = null;

  private constructor(
    private readonly s: State,
    private readonly file: RideFile,
    private readonly clock: Clock,
  ) {}

  static start(options: RideOptions): StartResult {
    const parsed = parseWorkout(options.text);
    if (!parsed.ok)
      return {
        ok: false,
        message:
          "This Workout has errors, so it cannot be ridden. Fix it in the editor.",
      };
    if (options.ftp === null)
      return {
        ok: false,
        message:
          "Set your FTP before riding, so every target resolves to watts.",
      };
    if (!options.turbo.connected)
      return {
        ok: false,
        message:
          "The Turbo is not connected. Pair it before starting the Ride.",
      };
    const ftp = options.ftp;
    const steps = parsed.workout.steps.map((step): WorkoutStep => {
      const watts = (value: number) =>
        step.target.unit === "w" ? value : (value * ftp) / 100;
      const target =
        step.target.kind === "ramp"
          ? {
              kind: "ramp" as const,
              from: watts(step.target.from),
              to: watts(step.target.to),
              unit: "w" as const,
            }
          : {
              kind: "steady" as const,
              value: watts(step.target.value),
              unit: "w" as const,
            };
      return { ...step, target };
    });
    const event: RideEvent = {
      type: "ride-start",
      ts: options.clock.now(),
      name: options.name,
      text: options.text,
      ftp,
      steps,
      heartRateStrap: options.heartRateStrap !== null,
      powerMeter: options.powerMeter != null,
      speedModel: speedModel(options.riderWeight ?? DEFAULT_RIDER_WEIGHT),
    };
    options.file.append(JSON.stringify(event));
    const ride = new Ride(begin(event), options.file, options.clock);
    ride.connectTurbo(options.turbo);
    if (options.heartRateStrap) ride.connectStrap(options.heartRateStrap);
    ride.meter = options.powerMeter ?? null;
    return { ok: true, ride };
  }

  static recover(options: RecoverOptions): StartResult {
    let state: State;
    try {
      state = foldEvents(parseLines(options.file.lines()));
    } catch {
      return {
        ok: false,
        message:
          "This Ride File cannot be read, so the Ride cannot be Resumed.",
      };
    }
    if (state.phase === "finished")
      return { ok: false, message: "This Ride is already finished." };
    const ride = new Ride(state, options.file, options.clock);
    ride.record({ type: "crash-recovery", ts: ride.now() });
    return { ok: true, ride };
  }

  get state(): RideState {
    return this.s;
  }

  get target(): number {
    return targetPower(this.s);
  }

  tick(): void {
    if (this.closed) return;
    const { turbo } = this;
    if (!turbo || this.s.turbo !== "connected") return;
    if (this.s.phase === "waiting") {
      if ((this.powerReading(turbo).power ?? 0) > PEDAL_THRESHOLD_WATTS)
        this.record({ type: "pedal", ts: this.now() });
    } else {
      this.catchUp();
    }
    this.applyTarget();
  }

  private powerReading(turbo: Turbo): Reading {
    const reading = turbo.reading();
    const meterPower = this.meter?.connected
      ? this.meter.reading().power
      : null;
    return meterPower === null ? reading : { ...reading, power: meterPower };
  }

  private catchUp(): void {
    const { turbo, strap } = this;
    if (this.closed || !turbo || this.s.turbo !== "connected") return;
    const now = this.now();
    if (this.s.nextSampleAt === null || this.s.nextSampleAt > now) return;
    const reading = this.powerReading(turbo);
    const heartRate =
      strap && this.s.heartRate === "connected"
        ? strap.reading().heartRate
        : null;
    while (this.s.nextSampleAt !== null && this.s.nextSampleAt <= now) {
      const model = this.s.speedModel;
      const speed = model ? virtualSpeed(reading.power ?? 0, model) : undefined;
      this.record({
        type: "sample",
        ts: this.s.nextSampleAt,
        power: reading.power ?? 0,
        heartRate,
        cadence: reading.cadence,
        target: this.target,
        adjustment: this.s.adjustment,
        ...(speed === undefined
          ? {}
          : {
              speed: round(speed, 3),
              distance: round(this.s.distance + speed * (SAMPLE_MS / 1000), 2),
            }),
      });
    }
  }

  pause(): ActionResult {
    this.catchUp();
    const p = this.s.phase;
    if (p === "paused") return refuse("The Ride is already Paused.");
    if (p !== "riding" && p !== "cooldown")
      return refuse(this.idleMessage("pause"));
    return this.act({ type: "pause", ts: this.now(), reason: "rider" });
  }

  resume(): ActionResult {
    if (this.closed) return refuse("There is no Ride in progress.");
    if (this.s.phase !== "paused") {
      return refuse(
        this.s.phase === "waiting"
          ? "The Ride starts when you start pedalling."
          : "The Ride is not Paused.",
      );
    }
    if (this.s.turbo !== "connected" || !this.turbo)
      return refuse("The Turbo is not connected. Re-pair it before resuming.");
    return this.act({ type: "resume", ts: this.now() });
  }

  adjust(delta: number): ActionResult {
    this.catchUp();
    const p = this.s.phase;
    if (this.closed || (p !== "waiting" && p !== "riding" && p !== "paused")) {
      return refuse(
        "Intensity can only be adjusted before or during the Workout.",
      );
    }
    if (delta !== 1 && delta !== -1)
      return refuse("Intensity is adjusted in 1% steps.");
    if (Math.abs(this.s.adjustment + delta) > MAX_INTENSITY_ADJUSTMENT) {
      return refuse(
        `Intensity Adjustment is limited to ${MAX_INTENSITY_ADJUSTMENT}% either way.`,
      );
    }
    return this.act({ type: "adjust", ts: this.now(), delta });
  }

  skip(): ActionResult {
    this.catchUp();
    if (this.s.phase !== "riding")
      return refuse(this.idleMessage("skip a Step"));
    return this.act({ type: "skip", ts: this.now() });
  }

  lap(): ActionResult {
    this.catchUp();
    if (this.s.phase !== "riding") return refuse(this.idleMessage("add a Lap"));
    return this.act({ type: "lap", ts: this.now() });
  }

  pairTurbo(turbo: Turbo): ActionResult {
    if (this.closed) return refuse("There is no Ride in progress.");
    if (!turbo.connected)
      return refuse("The Turbo is not connected. Try pairing it again.");
    this.connectTurbo(turbo);
    if (this.s.turbo !== "connected")
      this.record({ type: "turbo-return", ts: this.now() });
    this.applyTarget();
    return OK;
  }

  pairHeartRateStrap(strap: Device): ActionResult {
    if (this.closed) return refuse("There is no Ride in progress.");
    if (!strap.connected)
      return refuse(
        "The heart-rate strap is not connected. Try pairing it again.",
      );
    this.connectStrap(strap);
    if (this.s.heartRate !== "connected")
      this.record({ type: "heart-rate-return", ts: this.now() });
    return OK;
  }

  pairPowerMeter(meter: Device | null): ActionResult {
    if (this.closed) return refuse("There is no Ride in progress.");
    if (meter && !meter.connected)
      return refuse("The power meter is not connected. Try pairing it again.");
    this.meter = meter;
    return OK;
  }

  finish(): ActionResult {
    if (this.closed) return refuse("There is no Ride in progress.");
    this.catchUp();
    if (this.s.samples.length === 0)
      return refuse(
        "Nothing recorded yet, so there is no Ride to keep. Discard it instead.",
      );
    const result = this.act({ type: "finish", ts: this.now() });
    this.stopListening();
    return result;
  }

  discard(): void {
    if (this.discarded) return;
    this.discarded = true;
    this.file.clear();
    this.sendLowDefault();
    this.stopListening();
  }

  private get closed(): boolean {
    return this.discarded || this.s.phase === "finished";
  }

  private idleMessage(action: string): string {
    switch (this.s.phase) {
      case "waiting":
        return `Start pedalling before you ${action}.`;
      case "paused":
        return `The Ride is Paused. Resume before you ${action}.`;
      case "cooldown":
        return `The Workout is over; you can't ${action} in cool-down.`;
      default:
        return "There is no Ride in progress.";
    }
  }

  private connectTurbo(turbo: Turbo): void {
    this.unsubscribeTurbo?.();
    this.turbo = turbo;
    this.lastSent = null;
    this.unsubscribeTurbo = turbo.onConnectionChange((connected) =>
      this.onTurbo(connected),
    );
    this.applyTarget();
  }

  private connectStrap(strap: Device): void {
    this.unsubscribeStrap?.();
    this.strap = strap;
    this.unsubscribeStrap = strap.onConnectionChange((connected) =>
      this.onHeartRate(connected),
    );
  }

  private onTurbo(connected: boolean): void {
    if (this.closed) return;
    if (connected) {
      if (this.s.turbo === "dropped")
        this.record({ type: "turbo-return", ts: this.now() });
      this.lastSent = null;
      this.applyTarget();
      return;
    }
    if (this.s.turbo !== "connected") return;
    const recording = this.s.phase === "riding" || this.s.phase === "cooldown";
    this.record({ type: "turbo-drop", ts: this.now() });
    if (recording)
      this.record({
        type: "pause",
        ts: this.now(),
        reason: "turbo-disconnected",
      });
  }

  private onHeartRate(connected: boolean): void {
    if (this.closed) return;
    if (connected && this.s.heartRate === "dropped")
      this.record({ type: "heart-rate-return", ts: this.now() });
    if (!connected && this.s.heartRate === "connected")
      this.record({ type: "heart-rate-drop", ts: this.now() });
  }

  private act(event: RideEvent): ActionResult {
    if (this.discarded) return refuse("This Ride was discarded.");
    this.record(event);
    this.applyTarget();
    return OK;
  }

  private record(event: RideEvent): void {
    this.file.append(JSON.stringify(event));
    apply(this.s, event);
  }

  private applyTarget(): void {
    if (this.s.turbo !== "connected" || !this.turbo?.connected) return;
    const target = this.target;
    if (target === this.lastSent) return;
    this.turbo.setTargetPower(target);
    this.lastSent = target;
  }

  private sendLowDefault(): void {
    if (!this.turbo?.connected || this.lastSent === LOW_DEFAULT_WATTS) return;
    this.turbo.setTargetPower(LOW_DEFAULT_WATTS);
    this.lastSent = LOW_DEFAULT_WATTS;
  }

  private stopListening(): void {
    this.unsubscribeTurbo?.();
    this.unsubscribeStrap?.();
    this.unsubscribeTurbo = this.unsubscribeStrap = null;
  }

  private now(): number {
    return this.clock.now();
  }
}
