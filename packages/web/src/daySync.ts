import {
  type DateRange,
  intervalsIcuActivitySource,
  type Library,
  type SyncResult,
  type Thresholds,
} from "@turbo/core";
import { oneImportAtATime } from "./importGuard.js";
import { syncFailureMessage } from "./SyncIntervals.js";
import { getFromIntervals } from "./storage.js";
import { syncRidesNow } from "./syncStatus.js";
import type { RideCommands } from "./waitingRides.js";

export interface DayContext {
  readonly commands: RideCommands;
  readonly library: Library;
  readonly thresholds: Thresholds;
}

export interface DayService {
  readonly name: string;
  connected(library: Library): boolean;
  bring(range: DateRange, context: DayContext): Promise<SyncResult>;
}

const source = intervalsIcuActivitySource(getFromIntervals);

export const DAY_SERVICES: readonly DayService[] = [
  {
    name: "intervals.icu",
    connected: (library) => library.intervalsCredentials !== null,
    bring: (range, context) =>
      context.commands.syncIntervals(
        range,
        context.library.intervalsCredentials,
        source,
        context.thresholds,
      ),
  },
];

export interface DaySyncLine {
  readonly source: string;
  readonly text: string;
  readonly failed: boolean;
}

export type DaySyncResult =
  | {
      readonly kind: "done";
      readonly lines: readonly DaySyncLine[];
      readonly connected: number;
    }
  | { readonly kind: "busy" };

export type DevicesAnswer =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: string };

const ownDevices = (): Promise<DevicesAnswer> => syncRidesNow();

const serviceLine = (name: string, r: SyncResult): DaySyncLine => {
  if (!r.ok) return { source: name, text: r.message, failed: true };
  if (r.stopped) return { source: name, text: r.stopped.message, failed: true };
  const n = r.activities.filter((a) => a.status === "imported").length;
  const missed = r.activities.flatMap((a) => {
    if (a.status === "no-file" || a.status === "failed")
      return [`${a.name} (${a.message})`];
    if (a.status === "recorded" && a.message !== "Already in the app")
      return [`${a.name} (${a.message})`];
    return [];
  });
  if (r.unreadable) missed.push(`${r.unreadable} with no details from ${name}`);
  const brought = n === 0 ? "" : n === 1 ? "1 new Ride." : `${n} new Rides.`;
  if (missed.length > 0)
    return {
      source: name,
      text: [brought, `Not brought in: ${missed.join(", ")}.`]
        .filter(Boolean)
        .join(" "),
      failed: true,
    };
  if (n === 0) return { source: name, text: "Nothing new.", failed: false };
  return { source: name, text: brought, failed: false };
};

export async function syncDay(
  day: string,
  context: DayContext,
  options: {
    readonly services?: readonly DayService[];
    readonly devices?: () => Promise<DevicesAnswer>;
  } = {},
): Promise<DaySyncResult> {
  const guarded = await oneImportAtATime(async (): Promise<DaySyncResult> => {
    const services = options.services ?? DAY_SERVICES;
    const devices = options.devices ?? ownDevices;
    const lines: DaySyncLine[] = [];
    const devicesLine = async (): Promise<DaySyncLine> => {
      try {
        const a = await devices();
        return a.ok
          ? { source: "Your devices", text: "Synced.", failed: false }
          : { source: "Your devices", text: a.reason, failed: true };
      } catch (e) {
        return {
          source: "Your devices",
          text: syncFailureMessage(e),
          failed: true,
        };
      }
    };
    lines.push(await devicesLine());
    let connected = 0;
    let brought = false;
    for (const s of services) {
      if (!s.connected(context.library)) continue;
      connected += 1;
      try {
        const result = await s.bring({ from: day, to: day }, context);
        if (result.ok && result.activities.some((x) => x.status === "imported"))
          brought = true;
        lines.push(serviceLine(s.name, result));
      } catch (e) {
        lines.push({
          source: s.name,
          text: syncFailureMessage(e),
          failed: true,
        });
      }
    }
    if (brought) lines[0] = await devicesLine();
    return { kind: "done", lines, connected };
  });
  return guarded.kind === "busy" ? { kind: "busy" } : guarded.value;
}

export function askFtpFirst(
  context: DayContext,
  services: readonly DayService[] = DAY_SERVICES,
): boolean {
  const { ftp } = context.thresholds;
  return (
    services.some((s) => s.connected(context.library)) && !(ftp && ftp > 0)
  );
}
