// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
/**
 * FIT export: generates a FIT activity file from a finished Ride File on demand
 * (ADR 0001: the live format is JSONL, FIT is only ever an export).
 *
 * Each sample covers the second ending at its timestamp. Pauses, Turbo drops and
 * crash gaps record no samples, so they appear as a timer stop and start event
 * around the gap and no record is invented inside it. A Resumed Ride is one
 * Ride File and so exports as one activity (one session).
 */
import { calculate } from "./calc.js";
import { foldRideFile, type RideSample, type RideState } from "./ride.js";

const FIT_EPOCH_MS = Date.UTC(1989, 11, 31);
const GAP_MS = 1500;
/** Distance in the FIT scale of 100 per metre, speed 1000 per m/s. */
const DISTANCE_SCALE = 100;
const SPEED_SCALE = 1000;
const LAP_AVG = { power: 19, heartRate: 15, cadence: 17 };
const SESSION_AVG = { power: 20, heartRate: 16, cadence: 18 };

// FIT base types.
const ENUM = 0x00;
const UINT8 = 0x02;
const UINT16 = 0x84;
const UINT32 = 0x86;
const UINT32Z = 0x8c;
const STRING = 0x07;

// Global message numbers.
const FILE_ID = 0;
const SESSION = 18;
const LAP = 19;
const RECORD = 20;
const EVENT = 21;
const WORKOUT = 26;
const ACTIVITY = 34;
/** FIT sport cycling, and sub sport virtual activity (what Strava shows as a virtual ride). */
const SPORT_CYCLING = 2;
const SUB_SPORT_VIRTUAL = 58;
const WORKOUT_NAME_BYTES = 32;

interface Field {
  readonly num: number;
  readonly type: number;
  /** Absent values are written as the type's invalid value. */
  readonly value: number | null | undefined;
  /** Text for a STRING field, written null-terminated in a fixed width. */
  readonly text?: string;
  readonly size?: number;
}

const SIZE: Record<number, number> = {
  [STRING]: 1,
  [ENUM]: 1,
  [UINT8]: 1,
  [UINT16]: 2,
  [UINT32]: 4,
  [UINT32Z]: 4,
};
const INVALID: Record<number, number> = {
  [ENUM]: 0xff,
  [UINT8]: 0xff,
  [UINT16]: 0xffff,
  [UINT32]: 0xffffffff,
  [UINT32Z]: 0,
};

function crc16(bytes: readonly number[], crc = 0): number {
  const table = [
    0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001,
    0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400,
  ];
  for (const byte of bytes) {
    let tmp = table[crc & 0xf]!;
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ table[byte & 0xf]!;
    tmp = table[crc & 0xf]!;
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ table[(byte >> 4) & 0xf]!;
  }
  return crc;
}

function littleEndian(value: number, size: number): number[] {
  return Array.from(
    { length: size },
    (_, i) => Math.floor(value / 2 ** (8 * i)) & 0xff,
  );
}

/** Code point as UTF-8 bytes. */
function utf8(codePoint: number): number[] {
  if (codePoint < 0x80) return [codePoint];
  if (codePoint < 0x800)
    return [0xc0 | (codePoint >> 6), 0x80 | (codePoint & 0x3f)];
  if (codePoint < 0x10000)
    return [
      0xe0 | (codePoint >> 12),
      0x80 | ((codePoint >> 6) & 0x3f),
      0x80 | (codePoint & 0x3f),
    ];
  return [
    0xf0 | (codePoint >> 18),
    0x80 | ((codePoint >> 12) & 0x3f),
    0x80 | ((codePoint >> 6) & 0x3f),
    0x80 | (codePoint & 0x3f),
  ];
}

/** UTF-8 cut on a character boundary, null-terminated, zero padded to the width. */
function fitText(text: string, width: number): number[] {
  const bytes: number[] = [];
  for (const ch of text) {
    const encoded = utf8(ch.codePointAt(0)!);
    if (bytes.length + encoded.length > width - 1) break;
    bytes.push(...encoded);
  }
  return [...bytes, ...Array<number>(width - bytes.length).fill(0)];
}

class FitWriter {
  private readonly data: number[] = [];
  private readonly defined = new Map<number, string>();

  /** Writes a data message, preceded by its definition when the local slot changes. */
  message(local: number, globalNum: number, fields: readonly Field[]): void {
    const shape = `${globalNum}:${fields.map((f) => `${f.num}/${f.type}`).join(",")}`;
    if (this.defined.get(local) !== shape) {
      this.data.push(
        0x40 | local,
        0,
        0,
        ...littleEndian(globalNum, 2),
        fields.length,
      );
      for (const f of fields)
        this.data.push(f.num, f.size ?? SIZE[f.type]!, f.type);
      this.defined.set(local, shape);
    }
    this.data.push(local);
    for (const f of fields) {
      if (f.type === STRING) {
        this.data.push(...fitText(f.text ?? "", f.size!));
        continue;
      }
      const size = SIZE[f.type]!;
      const v = f.value;
      this.data.push(
        ...littleEndian(
          v === null || v === undefined ? INVALID[f.type]! : Math.round(v),
          size,
        ),
      );
    }
  }

  finish(): Uint8Array<ArrayBuffer> {
    const header = [
      14,
      0x20,
      ...littleEndian(2132, 2),
      ...littleEndian(this.data.length, 4),
      0x2e,
      0x46,
      0x49,
      0x54,
    ];
    header.push(...littleEndian(crc16(header), 2));
    const body = [...header, ...this.data];
    return Uint8Array.from([...body, ...littleEndian(crc16(body), 2)]);
  }
}

const fitTime = (ms: number) => Math.round((ms - FIT_EPOCH_MS) / 1000);
const mean = (values: readonly number[]) =>
  values.length === 0
    ? null
    : values.reduce((a, b) => a + b, 0) / values.length;
const present = (values: readonly (number | null)[]) =>
  values.filter((v): v is number => v !== null);

interface Span {
  readonly samples: readonly RideSample[];
}

function summary(span: Span) {
  const { samples } = span;
  const start = samples[0]!.ts - 1000;
  const end = samples[samples.length - 1]!.ts;
  return {
    start,
    end,
    elapsed: end - start,
    timer: samples.length * 1000,
    power: mean(samples.map((s) => s.power)),
    heartRate: mean(present(samples.map((s) => s.heartRate))),
    cadence: mean(present(samples.map((s) => s.cadence))),
  };
}

/** Lap and session messages share a shape but number their average fields differently. */
function spanFields(
  index: number,
  span: Span,
  avg: { power: number; heartRate: number; cadence: number },
  distanceBefore: number | null,
  extra: readonly Field[] = [],
): Field[] {
  const s = summary(span);
  const endDistance = span.samples[span.samples.length - 1]!.distance;
  const distance =
    endDistance === null || distanceBefore === null
      ? null
      : (endDistance - distanceBefore) * DISTANCE_SCALE;
  return [
    { num: 253, type: UINT32, value: fitTime(s.end) },
    { num: 2, type: UINT32, value: fitTime(s.start) },
    { num: 7, type: UINT32, value: s.elapsed },
    { num: 8, type: UINT32, value: s.timer },
    { num: 9, type: UINT32, value: distance },
    { num: avg.power, type: UINT16, value: s.power },
    { num: avg.heartRate, type: UINT8, value: s.heartRate },
    { num: avg.cadence, type: UINT8, value: s.cadence },
    { num: 254, type: UINT16, value: index },
    { num: 0, type: ENUM, value: 9 },
    { num: 1, type: ENUM, value: 1 },
    ...extra,
  ];
}

function timerEvent(ts: number, start: boolean): Field[] {
  return [
    { num: 253, type: UINT32, value: fitTime(ts) },
    { num: 0, type: ENUM, value: 0 },
    { num: 1, type: ENUM, value: start ? 0 : 4 },
  ];
}

/**
 * Builds a FIT activity file from a finished Ride File's lines. Throws if the
 * Ride did not finish or recorded no samples.
 */
export function exportFit(lines: readonly string[]): Uint8Array<ArrayBuffer> {
  const state: RideState = foldRideFile(lines);
  if (state.phase !== "finished")
    throw new Error("Only a finished Ride can be exported");
  const samples = state.samples;
  if (samples.length === 0)
    throw new Error(
      "This Ride recorded no samples, so there is nothing to export",
    );

  // Empty Laps (a skipped Step) have no time to describe and are left out.
  const laps = state.laps.filter((l) => l.sampleCount > 0);
  const lapEndsAt = new Map<number, number[]>();
  laps.forEach((l, i) => {
    const lastSampleIndex = l.firstSample + l.sampleCount - 1;
    lapEndsAt.set(lastSampleIndex, [
      ...(lapEndsAt.get(lastSampleIndex) ?? []),
      i,
    ]);
  });

  /** The running distance before a sample; a Ride File from before Virtual Speed has none. */
  const distanceBefore = (index: number) =>
    index === 0 ? 0 : (samples[index - 1]!.distance ?? null);

  const w = new FitWriter();
  const first = samples[0]!;
  const last = samples[samples.length - 1]!;
  w.message(0, FILE_ID, [
    { num: 0, type: ENUM, value: 4 },
    { num: 1, type: UINT16, value: 255 },
    { num: 2, type: UINT16, value: 0 },
    { num: 3, type: UINT32Z, value: 1 },
    { num: 4, type: UINT32, value: fitTime(first.ts - 1000) },
  ]);
  w.message(1, EVENT, timerEvent(first.ts - 1000, true));
  samples.forEach((s, i) => {
    w.message(2, RECORD, [
      { num: 253, type: UINT32, value: fitTime(s.ts) },
      { num: 3, type: UINT8, value: s.heartRate },
      { num: 4, type: UINT8, value: s.cadence },
      {
        num: 5,
        type: UINT32,
        value: s.distance === null ? null : s.distance * DISTANCE_SCALE,
      },
      {
        num: 6,
        type: UINT16,
        value: s.speed === null ? null : s.speed * SPEED_SCALE,
      },
      { num: 7, type: UINT16, value: s.power },
    ]);
    for (const n of lapEndsAt.get(i) ?? []) {
      const lap = laps[n]!;
      w.message(
        3,
        LAP,
        spanFields(
          n,
          {
            samples: samples.slice(
              lap.firstSample,
              lap.firstSample + lap.sampleCount,
            ),
          },
          LAP_AVG,
          distanceBefore(lap.firstSample),
        ),
      );
    }
    const next = samples[i + 1];
    if (next && next.ts - s.ts > GAP_MS) {
      w.message(1, EVENT, timerEvent(s.ts, false));
      w.message(1, EVENT, timerEvent(next.ts - 1000, true));
    }
  });
  w.message(1, EVENT, timerEvent(last.ts, false));

  // The same numbers Analysis shows for the Ride; total work is in joules.
  const stats = calculate(
    samples.map((p) => p.power),
    state.ftp,
  );
  const sessionNumbers: Field[] = stats
    ? [
        { num: 48, type: UINT32, value: stats.workKj * 1000 },
        { num: 34, type: UINT16, value: stats.normalizedPower },
        { num: 35, type: UINT16, value: stats.load * 10 },
        { num: 36, type: UINT16, value: stats.intensityFactor * 1000 },
        { num: 45, type: UINT16, value: state.ftp },
      ]
    : [];
  w.message(6, WORKOUT, [
    { num: 4, type: ENUM, value: SPORT_CYCLING },
    {
      num: 8,
      type: STRING,
      value: 0,
      text: state.name,
      size: WORKOUT_NAME_BYTES,
    },
  ]);
  w.message(
    4,
    SESSION,
    spanFields(0, { samples }, SESSION_AVG, 0, [
      { num: 5, type: ENUM, value: SPORT_CYCLING },
      { num: 6, type: ENUM, value: SUB_SPORT_VIRTUAL },
      { num: 25, type: UINT16, value: 0 },
      { num: 26, type: UINT16, value: laps.length },
      ...sessionNumbers,
    ]),
  );
  const whole = summary({ samples });
  w.message(5, ACTIVITY, [
    { num: 253, type: UINT32, value: fitTime(last.ts) },
    { num: 0, type: UINT32, value: whole.timer },
    { num: 1, type: UINT16, value: 1 },
    { num: 2, type: ENUM, value: 0 },
    { num: 3, type: ENUM, value: 26 },
    { num: 4, type: ENUM, value: 1 },
  ]);
  return w.finish();
}
