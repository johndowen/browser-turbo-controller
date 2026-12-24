export type SyncKind = "settings" | "workouts" | "plans" | "rides" | "imported";
export const SYNC_KINDS: readonly SyncKind[] = [
  "settings",
  "workouts",
  "plans",
  "rides",
  "imported",
];
type SyncPhase = "never" | "syncing" | "synced" | "failed";
export interface SyncStatus {
  readonly phase: SyncPhase;
  readonly lastSyncedAt: number | null;
  readonly error: string | null;
}
export type SyncStatuses = Readonly<Record<SyncKind, SyncStatus>>;

const initial: SyncStatus = { phase: "never", lastSyncedAt: null, error: null };
let statuses: SyncStatuses = {
  settings: initial,
  workouts: initial,
  plans: initial,
  rides: initial,
  imported: initial,
};
const listeners = new Set<() => void>();
const triggers = new Map<SyncKind, (fresh?: boolean) => void>();
const settled = new Map<SyncKind, number>();
const settledCount = (kind: SyncKind) => settled.get(kind) ?? 0;

export const getSyncStatuses = (): SyncStatuses => statuses;
export const subscribeSyncStatus = (l: () => void): (() => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export function setSyncStatus(
  kind: SyncKind,
  change: Partial<SyncStatus>,
): void {
  statuses = { ...statuses, [kind]: { ...statuses[kind], ...change } };
  if (change.phase && change.phase !== "syncing")
    settled.set(kind, settledCount(kind) + 1);
  for (const l of [...listeners]) l();
}
export function registerSyncTrigger(
  kind: SyncKind,
  trigger: (fresh?: boolean) => void,
): void {
  triggers.set(kind, trigger);
}

export function syncRidesNow(timeoutMs = 30_000): Promise<boolean> {
  const ride: SyncKind[] = ["rides", "imported"];
  const kinds = ride.filter((k) => triggers.has(k));
  const before = new Map(kinds.map((k) => [k, settledCount(k)]));
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      if (kinds.some((k) => settledCount(k) === before.get(k))) return;
      done(kinds.every((k) => statuses[k].phase === "synced"));
    };
    const done = (ok: boolean) => {
      clearTimeout(timer);
      listeners.delete(check);
      resolve(ok);
    };
    listeners.add(check);
    timer = setTimeout(() => done(false), timeoutMs);
    for (const k of kinds) triggers.get(k)?.(true);
  });
}

export function syncNow(): void {
  for (const t of triggers.values()) t(true);
}

export function plainError(e: unknown): string {
  const text = e instanceof Error ? e.message : "";
  if (e instanceof Error && e.name === "SyncTimeout")
    return "The server took too long to answer.";
  if (e instanceof Error && e.name === "StorageUnavailable")
    return "Your account storage is unavailable. New Rides stay on this device and will upload later.";
  const code = /\b([45]\d\d)\b/.exec(text)?.[1];
  if (code === "401" || code === "403")
    return "The server did not accept your sign-in.";
  if (code) return `The server had a problem (error ${code}).`;
  if (e instanceof TypeError) return "No connection to the server.";
  return "Something went wrong while syncing.";
}
