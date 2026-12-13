import type {
  DeviceStore,
  LibraryStore,
  RideFileStore,
  RideUpload,
} from "@turbo/core";
import { indexedDbDeviceStore } from "./deviceStore";
import { indexedDbLibraryStore, indexedDbRideFileStore } from "./storage";

export const TAKEOVER_KEY = "turbo.takeover";
const UPLOADS = "rides.uploads";

interface Marker {
  readonly account: string;
  readonly done: boolean;
}
interface Ride {
  readonly id: string;
}

const readMarker = (): Marker | null => {
  const raw = localStorage.getItem(TAKEOVER_KEY);
  if (!raw) return null;
  const parsed: Marker = JSON.parse(raw);
  return parsed;
};
const writeMarker = (marker: Marker) =>
  localStorage.setItem(TAKEOVER_KEY, JSON.stringify(marker));

export async function takeOver(account: string): Promise<void> {
  const marker = readMarker();
  if (marker && (marker.account !== account || marker.done)) return;
  if (!marker) writeMarker({ account, done: false });

  const from = await indexedDbLibraryStore();
  const to = await indexedDbLibraryStore(account);
  const haveWorkouts = new Set((await to.listWorkouts()).map((w) => w.id));
  for (const w of await from.listWorkouts())
    if (!haveWorkouts.has(w.id)) await to.putWorkout(w);
  const havePlans = new Set((await to.listPlans()).map((p) => p.date));
  for (const p of await from.listPlans())
    if (!havePlans.has(p.date)) await to.putPlan(p);
  const profile = await from.getProfile();
  if (profile && !(await to.getProfile())) await to.putProfile(profile);

  const errors: unknown[] = [];
  const onError = (e: unknown) => errors.push(e);
  const fromFiles = await indexedDbRideFileStore(onError);
  const toFiles = await indexedDbRideFileStore(onError, account);
  const rideIds = await fromFiles.ids();
  const expected = new Map<string, number>();
  for (const id of rideIds) {
    const source = await fromFiles.read(id);
    const have = (await toFiles.read(id)).length;
    const file = toFiles.file(id, source.slice(0, have));
    for (const line of source.slice(have)) file.append(line);
    expected.set(id, source.length);
  }
  for (const [id, count] of expected) {
    let got = (await toFiles.read(id)).length;
    for (let i = 0; got < count && i < 100; i++)
      got = (await toFiles.read(id)).length;
    if (got !== count || errors.length > 0)
      throw new Error(`Ride ${id} was not copied completely`);
  }

  const fromDevice = await indexedDbDeviceStore<Ride>();
  const toDevice = await indexedDbDeviceStore<Ride>(undefined, account);
  const haveRides = await toDevice.load("rides");
  const known = new Set(haveRides.map((r) => r.id));
  const extra = (await fromDevice.load("rides")).filter(
    (r) => !known.has(r.id),
  );
  if (extra.length > 0) await toDevice.save("rides", [...haveRides, ...extra]);
  const queued = await toDevice.outbox.load(UPLOADS);
  const queuedIds = new Set(queued.map((e) => e.id));
  const all = [
    ...new Set([
      ...rideIds,
      ...(await fromDevice.load("rides")).map((r) => r.id),
    ]),
  ];
  const add = all
    .filter((id) => !queuedIds.has(id))
    .map((id) => ({ id, failures: 0, lastTriedAt: 0 }));
  if (add.length > 0) await toDevice.outbox.save(UPLOADS, [...queued, ...add]);

  writeMarker({ account, done: true });
}

export interface AccountStores {
  readonly library: LibraryStore;
  readonly files: RideFileStore;
  readonly device: DeviceStore<RideUpload>;
}

export async function openAccountStores(
  area: string | undefined,
  onWriteError: (error: unknown) => void,
): Promise<AccountStores> {
  if (area) await takeOver(area).catch(() => undefined);
  return {
    library: await indexedDbLibraryStore(area),
    files: await indexedDbRideFileStore(onWriteError, area),
    device: await indexedDbDeviceStore<RideUpload>(undefined, area),
  };
}
