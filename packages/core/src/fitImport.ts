// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
import {
  type OutdoorLoad,
  outdoorLoad,
  type Thresholds,
} from "./outdoorLoad.js";

const SMART_RECORDING_SECONDS = 10;
const FIT_EPOCH_MS = Date.UTC(1989, 11, 31);
const MIN_UTC_TIMESTAMP = 0x10000000;

export interface OutdoorSample {
  readonly ts: number;
  readonly power: number | null;
  readonly heartRate: number | null;
  readonly cadence: number | null;
  readonly speed: number | null;
  readonly distance: number | null;
  readonly lat?: number;
  readonly lng?: number;
}

export interface OutdoorSummary {
  readonly durationSeconds: number;
  readonly elapsedSeconds: number;
  readonly averagePower: number | null;
  readonly averageHeartRate: number | null;
  readonly averageCadence: number | null;
  readonly maxPower: number | null;
  readonly maxHeartRate: number | null;
  readonly averageSpeed: number | null;
  readonly distanceMeters: number | null;
  readonly climbMeters?: number;
}

export interface OutdoorRide {
  readonly identity: string;
  readonly startedAt: number;
  readonly samples: readonly OutdoorSample[];
  readonly summary: OutdoorSummary;
  readonly load: OutdoorLoad;
  readonly name?: string;
  readonly indoor?: boolean;
}

export type FitImportResult =
  | { readonly ok: true; readonly ride: OutdoorRide }
  | { readonly ok: false; readonly reason: string };

interface RawRecord {
  readonly time: number;
  readonly power: number | null;
  readonly heartRate: number | null;
  readonly cadence: number | null;
  readonly speed: number | null;
  readonly distance: number | null;
  readonly altitude: number | null;
  readonly pos: { readonly lat: number; readonly lng: number } | null;
}

interface Decoded {
  readonly records: RawRecord[];
  readonly serial: number | null;
  readonly timeCreated: number | null;
}

class FitError extends Error {}

interface FieldDef {
  readonly num: number;
  readonly size: number;
}
interface Definition {
  readonly littleEndian: boolean;
  readonly globalNum: number;
  readonly fields: readonly FieldDef[];
  readonly developerBytes: number;
}

const FILE_ID = 0;
const RECORD = 20;

function crc16(bytes: Uint8Array, end: number): number {
  const table = [
    0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001,
    0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400,
  ];
  let crc = 0;
  for (let i = 0; i < end; i++) {
    const byte = bytes[i]!;
    let tmp = table[crc & 0xf]!;
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ table[byte & 0xf]!;
    tmp = table[crc & 0xf]!;
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ table[(byte >> 4) & 0xf]!;
  }
  return crc;
}

function readUnsigned(
  bytes: Uint8Array,
  at: number,
  size: number,
  littleEndian: boolean,
): number | null {
  let value = 0;
  for (let i = 0; i < size; i++) {
    const b = bytes[at + (littleEndian ? size - 1 - i : i)]!;
    value = value * 256 + b;
  }
  return value === 256 ** size - 1 ? null : value;
}

function readSemicircles(
  bytes: Uint8Array,
  at: number,
  littleEndian: boolean,
): number | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset + at, 4);
  const raw = view.getInt32(0, littleEndian);
  if (raw === 0x7fffffff) return null;
  return Math.round(((raw * 180) / 2 ** 31) * 1e6) / 1e6;
}

function decode(bytes: Uint8Array): Decoded {
  if (bytes.length === 0) throw new FitError("The file is empty.");
  const headerSize = bytes[0]!;
  const hasSignature =
    bytes.length >= 12 &&
    String.fromCharCode(bytes[8]!, bytes[9]!, bytes[10]!, bytes[11]!) ===
      ".FIT";
  if ((headerSize !== 12 && headerSize !== 14) || !hasSignature)
    throw new FitError("This is not a FIT file.");
  if (bytes.length < headerSize) throw new FitError("The file is truncated.");
  const dataSize = readUnsigned(bytes, 4, 4, true) ?? 0;
  const end = headerSize + dataSize;
  if (bytes.length < end + 2) throw new FitError("The file is truncated.");
  if (headerSize === 14) {
    const headerCrc = readUnsigned(bytes, 12, 2, true);
    if (headerCrc !== 0 && headerCrc !== null && headerCrc !== crc16(bytes, 12))
      throw new FitError("The file is damaged (header checksum).");
  }
  const fileCrc = bytes[end]! | (bytes[end + 1]! << 8);
  if (fileCrc !== crc16(bytes, end))
    throw new FitError("The file is damaged (checksum).");

  const definitions = new Map<number, Definition>();
  const records: RawRecord[] = [];
  let serial: number | null = null;
  let timeCreated: number | null = null;
  let timestamp = 0;
  let at = headerSize;
  const need = (n: number) => {
    if (at + n > end) throw new FitError("The file is truncated.");
  };

  while (at < end) {
    const header = bytes[at++]!;
    let local: number;
    let compressedOffset: number | null = null;
    if (header & 0x80) {
      local = (header >> 5) & 0x03;
      compressedOffset = header & 0x1f;
    } else {
      local = header & 0x0f;
      if (header & 0x40) {
        need(5);
        const littleEndian = bytes[at + 1] === 0;
        const globalNum =
          readUnsigned(bytes, at + 2, 2, littleEndian) ?? 0xffff;
        const count = bytes[at + 4]!;
        at += 5;
        need(count * 3);
        const fields: FieldDef[] = [];
        for (let i = 0; i < count; i++)
          fields.push({
            num: bytes[at + i * 3]!,
            size: bytes[at + i * 3 + 1]!,
          });
        at += count * 3;
        let developerBytes = 0;
        if (header & 0x20) {
          need(1);
          const devCount = bytes[at++]!;
          need(devCount * 3);
          for (let i = 0; i < devCount; i++)
            developerBytes += bytes[at + i * 3 + 1]!;
          at += devCount * 3;
        }
        definitions.set(local, {
          littleEndian,
          globalNum,
          fields,
          developerBytes,
        });
        continue;
      }
    }

    const def = definitions.get(local);
    if (!def)
      throw new FitError("The file is damaged (data without a definition).");
    const size =
      def.fields.reduce((n, f) => n + f.size, 0) + def.developerBytes;
    need(size);
    const values = new Map<number, number | null>();
    let offset = at;
    let lat: number | null = null;
    let lng: number | null = null;
    for (const f of def.fields) {
      if (
        def.globalNum === RECORD &&
        f.size === 4 &&
        (f.num === 0 || f.num === 1)
      ) {
        const deg = readSemicircles(bytes, offset, def.littleEndian);
        if (f.num === 0) lat = deg;
        else lng = deg;
      }
      if (f.size === 1 || f.size === 2 || f.size === 4)
        values.set(
          f.num,
          readUnsigned(bytes, offset, f.size, def.littleEndian),
        );
      offset += f.size;
    }
    at += size;

    if (def.globalNum === FILE_ID) {
      const s = values.get(3);
      if (s !== undefined && s !== null && s !== 0) serial = s;
      timeCreated = values.get(4) ?? timeCreated;
    } else if (def.globalNum === RECORD) {
      const explicit = values.get(253);
      if (explicit !== undefined && explicit !== null) timestamp = explicit;
      else if (compressedOffset !== null) {
        timestamp =
          (timestamp & ~0x1f) +
          compressedOffset +
          (compressedOffset < (timestamp & 0x1f) ? 0x20 : 0);
      } else continue;
      if (timestamp < MIN_UTC_TIMESTAMP) continue;
      const speed = values.get(73) ?? values.get(6) ?? null;
      const distance = values.get(5) ?? null;
      const rawAlt = values.get(78) ?? values.get(2) ?? null;
      records.push({
        altitude: rawAlt === null ? null : rawAlt / 5 - 500,
        time: timestamp,
        power: values.get(7) ?? null,
        heartRate: values.get(3) ?? null,
        cadence: values.get(4) ?? null,
        speed: speed === null ? null : speed / 1000,
        distance: distance === null ? null : distance / 100,
        pos: lat !== null && lng !== null ? { lat, lng } : null,
      });
    }
  }
  return { records, serial, timeCreated };
}

function toSamples(records: readonly RawRecord[]): OutdoorSample[] {
  const bySecond = new Map<number, RawRecord>();
  for (const r of records) bySecond.set(r.time, r);
  const sorted = [...bySecond.values()].sort((a, b) => a.time - b.time);
  const samples: OutdoorSample[] = [];
  const sample = (
    time: number,
    r: RawRecord,
    distance: number | null,
  ): OutdoorSample => ({
    ts: FIT_EPOCH_MS + time * 1000,
    power: r.power,
    heartRate: r.heartRate,
    cadence: r.cadence,
    speed: r.speed,
    distance,
    ...(r.pos ? { lat: r.pos.lat, lng: r.pos.lng } : {}),
  });
  sorted.forEach((r, i) => {
    const previous = sorted[i - 1];
    if (
      previous &&
      r.time - previous.time > 1 &&
      r.time - previous.time <= SMART_RECORDING_SECONDS
    ) {
      const gap = r.time - previous.time;
      for (let t = previous.time + 1; t < r.time; t++) {
        const distance =
          previous.distance !== null && r.distance !== null
            ? previous.distance +
              ((r.distance - previous.distance) * (t - previous.time)) / gap
            : previous.distance;
        samples.push(sample(t, previous, distance));
      }
    }
    samples.push(sample(r.time, r, r.distance));
  });
  return samples;
}

const present = (values: readonly (number | null)[]) =>
  values.filter((v): v is number => v !== null);
const mean = (values: readonly number[]) =>
  values.length === 0
    ? null
    : values.reduce((a, b) => a + b, 0) / values.length;
const peak = (values: readonly number[]) =>
  values.length === 0 ? null : Math.max(...values);

function summarise(samples: readonly OutdoorSample[]): OutdoorSummary {
  const power = present(samples.map((s) => s.power));
  const heartRate = present(samples.map((s) => s.heartRate));
  const distances = present(samples.map((s) => s.distance));
  return {
    durationSeconds: samples.length,
    elapsedSeconds:
      Math.round((samples[samples.length - 1]!.ts - samples[0]!.ts) / 1000) + 1,
    averagePower: mean(power),
    averageHeartRate: mean(heartRate),
    averageCadence: mean(present(samples.map((s) => s.cadence))),
    maxPower: peak(power),
    maxHeartRate: peak(heartRate),
    averageSpeed: mean(present(samples.map((s) => s.speed))),
    distanceMeters:
      distances.length === 0 ? null : Math.max(...distances) - distances[0]!,
  };
}

const CLIMB_THRESHOLD = 3;

function climbOf(records: readonly RawRecord[]): number | null {
  const heights = [...records]
    .sort((a, b) => a.time - b.time)
    .flatMap((r) => (r.altitude === null ? [] : [r.altitude]));
  if (heights.length === 0) return null;
  let total = 0;
  let climbing = false;
  let low = heights[0] ?? 0;
  let high = low;
  for (const h of heights) {
    if (!climbing) {
      if (h < low) low = h;
      else if (h - low >= CLIMB_THRESHOLD) {
        total += h - low;
        high = h;
        climbing = true;
      }
    } else if (h > high) {
      total += h - high;
      high = h;
    } else if (high - h >= CLIMB_THRESHOLD) {
      low = h;
      climbing = false;
    }
  }
  return Math.round(total);
}

function fileIdentity({ serial, timeCreated }: Decoded): string {
  if (serial !== null) return `serial-${serial}`;
  if (timeCreated !== null) return `created-${timeCreated}`;
  return "unknown";
}

export function importFit(
  bytes: Uint8Array,
  thresholds: Thresholds,
): FitImportResult {
  let decoded: Decoded;
  try {
    decoded = decode(bytes);
  } catch (e) {
    return {
      ok: false,
      reason:
        e instanceof FitError
          ? e.message
          : "The file could not be read as a FIT file.",
    };
  }
  const samples = toSamples(decoded.records);
  if (samples.length === 0)
    return { ok: false, reason: "The file has no ride records." };

  const startedAt = samples[0]!.ts;
  const fileId = fileIdentity(decoded);
  const climb = climbOf(decoded.records);
  const summary = {
    ...summarise(samples),
    ...(climb === null ? {} : { climbMeters: climb }),
  };
  const watts = present(samples.map((s) => s.power));
  const heartRates = present(samples.map((s) => s.heartRate));
  const load = outdoorLoad(
    { watts, heartRates, durationSeconds: summary.durationSeconds },
    thresholds,
  );
  return {
    ok: true,
    ride: {
      identity: `${startedAt}:${fileId}`,
      startedAt,
      samples,
      summary,
      load,
    },
  };
}
