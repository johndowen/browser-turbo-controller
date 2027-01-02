import {
  onlineManager,
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  DEFAULT_RIDER_WEIGHT,
  DEFAULT_W_PRIME,
  type Library,
  type SeasonGoal,
  type SeasonPlan,
  type SettingKey,
  type SettingValues,
  type StartingForm,
  SYNCED_SETTINGS,
} from "@turbo/core";
import { refreshAnswers } from "./accountAnswers.js";
import { readAnswer } from "./accountCache.js";

const ENDPOINT = "/api/records-settings";
export const SETTINGS_KEY = ["settings"] as const;
export const NEEDS_CONNECTION = "Needs a connection to save";
export const SETTING_NOT_SAVED = "Could not save the setting.";
const SETTING_REFUSED = "The server would not accept this setting.";

export const ACCOUNT_SETTINGS = [
  "ftp",
  "wPrime",
  "riderWeight",
  "thresholdHeartRate",
  "birthYear",
  "compareWith",
  "startingForm",
  "seasonPlan",
  "seasonPlanAsked",
  "peakOfferDeclined",
  "rideDebrief",
  "aiToolsAdd",
  "intervalsCalendar",
  "whatsNewSeen",
  "genre",
  "coach",
] as const satisfies readonly SettingKey[];

const isKey = (k: unknown): k is SettingKey =>
  SYNCED_SETTINGS.some((s) => s === k);

const isAccountKey = (k: unknown): boolean =>
  ACCOUNT_SETTINGS.some((s) => s === k);

type SavedStamp = { value: unknown; at: number };
type SavedStamps = ReadonlyMap<string, SavedStamp>;

const savedStamps = new WeakMap<QueryClient, Map<string, SavedStamp>>();

function settingRows(body: unknown): unknown[] {
  if (typeof body !== "object" || body === null || !("settings" in body))
    return [];
  return Array.isArray(body.settings) ? body.settings : [];
}

function answeredAt(body: unknown): Map<string, number> {
  const answered = new Map<string, number>();
  for (const r of settingRows(body))
    if (
      typeof r === "object" &&
      r !== null &&
      "key" in r &&
      typeof r.key === "string" &&
      "at" in r &&
      typeof r.at === "number"
    )
      answered.set(r.key, r.at);
  return answered;
}

export async function fetchAccountSettings(
  fetcher: typeof fetch,
  token: string,
  newerNow?: () => SavedStamps | undefined,
): Promise<SettingValues> {
  const response = await fetcher(ENDPOINT, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(`${ENDPOINT} ${response.status}`);
  const body: unknown = await response.json();
  const values = readSettings(body);
  const newer = newerNow?.();
  if (newer === undefined) return values;
  const answered = answeredAt(body);
  for (const [key, saved] of newer)
    if (isKey(key) && saved.at > (answered.get(key) ?? -Infinity))
      values[key] = saved.value;
  return values;
}

export function rememberSaved(
  client: QueryClient,
  changes: readonly SettingChange[],
  saved: SettingValues,
): void {
  let map = savedStamps.get(client);
  if (map === undefined) {
    map = new Map();
    savedStamps.set(client, map);
  }
  for (const c of changes) {
    if (!(c.key in saved)) continue;
    const old = map.get(c.key);
    if (old === undefined || old.at <= c.at)
      map.set(c.key, { value: saved[c.key], at: c.at });
  }
}

export function savedNewerThanAnswers(
  client: QueryClient,
): SavedStamps | undefined {
  return savedStamps.get(client);
}

function readSettings(body: unknown): SettingValues {
  const values: SettingValues = {};
  for (const r of settingRows(body))
    if (
      typeof r === "object" &&
      r !== null &&
      "key" in r &&
      isKey(r.key) &&
      isAccountKey(r.key) &&
      "value" in r
    ) {
      const key: SettingKey = r.key;
      values[key] = r.value;
    }
  return values;
}

export async function accountHoldsSettings(
  client: QueryClient,
  token: () => Promise<string | null>,
  fetcher: typeof fetch,
): Promise<boolean> {
  try {
    const held = (values: SettingValues) =>
      ACCOUNT_SETTINGS.some(
        (k) =>
          k !== "seasonPlan" &&
          k !== "seasonPlanAsked" &&
          k !== "whatsNewSeen" &&
          values[k] !== undefined,
      );
    const cached = client.getQueryData<SettingValues>(SETTINGS_KEY);
    if (cached) return held(cached);
    const t = await token();
    if (!t) return false;
    return held(
      await client.fetchQuery({
        queryKey: SETTINGS_KEY,
        staleTime: Infinity,
        queryFn: () => fetchAccountSettings(fetcher, t),
      }),
    );
  } catch {
    return false;
  }
}

export async function cachedSettings(dbName: string): Promise<SettingValues> {
  const found = await readAnswer(dbName, SETTINGS_KEY);
  return typeof found === "object" && found !== null && !Array.isArray(found)
    ? { ...found }
    : {};
}

export interface SettingSave {
  readonly key: SettingKey;
  readonly value: unknown;
}

export interface SettingChange extends SettingSave {
  readonly at: number;
}

export async function saveSettingsTogether(
  fetcher: typeof fetch,
  token: string,
  changes: readonly SettingChange[],
): Promise<SettingValues> {
  if (!onlineManager.isOnline()) throw new Error(NEEDS_CONNECTION);
  let response: Response;
  try {
    response = await fetcher(ENDPOINT, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ settings: changes }),
    });
  } catch {
    throw new Error(SETTING_NOT_SAVED);
  }
  if (response.ok) {
    try {
      return readSettings(await response.json());
    } catch {
      throw new Error(SETTING_NOT_SAVED);
    }
  }
  if (response.status < 500 && response.status !== 429) {
    const body: unknown = await response.json().catch(() => null);
    throw new Error(
      typeof body === "object" &&
        body !== null &&
        "error" in body &&
        typeof body.error === "string"
        ? body.error
        : SETTING_REFUSED,
    );
  }
  throw new Error(SETTING_NOT_SAVED);
}

function refreshStartingForm(client: QueryClient): void {
  refreshAnswers(client);
}

export function saveSettingOptions(
  client: QueryClient,
  fetcher: typeof fetch,
  token: string,
  now: () => number = Date.now,
) {
  return {
    networkMode: "always" as const,
    mutationFn: async (change: SettingSave): Promise<void> => {
      if (!onlineManager.isOnline()) throw new Error(NEEDS_CONNECTION);
      const put = () =>
        fetcher(ENDPOINT, {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ ...change, at: now() }),
        });
      let response: Response;
      try {
        response = await put();
      } catch {
        throw new Error(SETTING_NOT_SAVED);
      }
      if (response.ok) return;
      if (response.status < 500 && response.status !== 429) {
        const body: unknown = await response.json().catch(() => null);
        throw new Error(
          typeof body === "object" &&
            body !== null &&
            "error" in body &&
            typeof body.error === "string"
            ? body.error
            : SETTING_REFUSED,
        );
      }
      throw new Error(SETTING_NOT_SAVED);
    },
    onSuccess: (_data: unknown, change: SettingSave) => {
      if (change.key === "startingForm") refreshStartingForm(client);
      return client.invalidateQueries({ queryKey: SETTINGS_KEY });
    },
  };
}

export function rideSettings(library: Library, account: SettingValues) {
  const num = (v: unknown): number | undefined =>
    typeof v === "number" && Number.isFinite(v) ? v : undefined;
  return {
    ftp: num(account.ftp) ?? library.ftp,
    wPrime: num(account.wPrime) ?? library.wPrime,
    riderWeight: num(account.riderWeight) ?? library.riderWeight,
    thresholdHeartRate:
      num(account.thresholdHeartRate) ?? library.thresholdHeartRate,
  };
}

export function useAccountSettings(
  token: (() => Promise<string | null>) | null,
): SettingValues | undefined {
  const client = useQueryClient();
  return useQuery({
    queryKey: SETTINGS_KEY,
    enabled: token !== null,
    queryFn: async () => {
      const t = await token?.();
      if (!t) throw new Error("Sign in required.");
      return fetchAccountSettings(fetch, t, () =>
        savedNewerThanAnswers(client),
      );
    },
  }).data;
}

export function useSaveSetting(token: (() => Promise<string | null>) | null) {
  const client = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: async (change: SettingSave): Promise<void> => {
      const t = await token?.();
      if (!t) throw new Error("Sign in required.");
      await saveSettingOptions(client, fetch, t, Date.now).mutationFn(change);
    },
    onSuccess: (_data: unknown, change: SettingSave) => {
      if (change.key === "startingForm") refreshStartingForm(client);
      return client.invalidateQueries({ queryKey: SETTINGS_KEY });
    },
  });
}

export function useCachedSettings(): SettingValues {
  return (
    useQuery<SettingValues>({
      queryKey: SETTINGS_KEY,
      enabled: false,
    }).data ?? {}
  );
}

const isStr = (v: unknown): v is string => typeof v === "string";

function seasonGoal(g: unknown): SeasonGoal | null {
  if (typeof g !== "object" || g === null) return null;
  const o = Object.fromEntries(Object.entries(g));
  if (!isStr(o.name)) return null;
  if (o.kind === "peak") {
    if (!isStr(o.date)) return null;
    if (o.targetFitness === undefined)
      return { kind: "peak", name: o.name, date: o.date };
    if (typeof o.targetFitness !== "number") return null;
    return {
      kind: "peak",
      name: o.name,
      date: o.date,
      targetFitness: o.targetFitness,
    };
  }
  if (o.kind === "raceSeason" || o.kind === "base") {
    if (!isStr(o.start) || !isStr(o.end)) return null;
    return { kind: o.kind, name: o.name, start: o.start, end: o.end };
  }
  return null;
}

export function seasonPlanAskDue(account: SettingValues): boolean {
  return (
    account.seasonPlanAsked !== true && accountSeasonPlan(account) === null
  );
}

export function accountSeasonPlan(account: SettingValues): SeasonPlan | null {
  const v: unknown = account.seasonPlan;
  if (typeof v !== "object" || v === null) return null;
  const { holdFitness, goals } = Object.fromEntries(Object.entries(v));
  if (
    !(holdFitness === null || typeof holdFitness === "number") ||
    !Array.isArray(goals)
  )
    return null;
  const out: SeasonGoal[] = [];
  for (const g of goals) {
    const goal = seasonGoal(g);
    if (!goal) return null;
    out.push(goal);
  }
  return { holdFitness, goals: out };
}

export function accountStartingForm(
  account: SettingValues,
): StartingForm | null {
  const v = account.startingForm;
  if (typeof v !== "object" || v === null) return null;
  const { fitness, fatigue, asOf } = Object.fromEntries(Object.entries(v));
  return typeof fitness === "number" &&
    Number.isFinite(fitness) &&
    typeof fatigue === "number" &&
    Number.isFinite(fatigue) &&
    typeof asOf === "string"
    ? { fitness, fatigue, asOf }
    : null;
}

export function libraryWithAccount(
  library: Library,
  account: SettingValues,
): Library {
  const num = (v: unknown): number | null =>
    typeof v === "number" && Number.isFinite(v) ? v : null;
  const weight = num(account.riderWeight);
  return new Proxy(library, {
    get(target, key) {
      if (key === "ftp") return num(account.ftp);
      if (key === "wPrime") return num(account.wPrime) ?? DEFAULT_W_PRIME;
      if (key === "riderWeight") return weight ?? DEFAULT_RIDER_WEIGHT;
      if (key === "riderWeightSet") return weight !== null;
      if (key === "thresholdHeartRate") return num(account.thresholdHeartRate);
      if (key === "birthYear") return num(account.birthYear);
      if (key === "compareWith")
        return account.compareWith === "men" || account.compareWith === "women"
          ? account.compareWith
          : null;
      if (key === "startingForm") return accountStartingForm(account);
      const value = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

export function riderSettings(library: Library, account: SettingValues = {}) {
  const accountWeight =
    typeof account.riderWeight === "number" &&
    Number.isFinite(account.riderWeight)
      ? account.riderWeight
      : null;
  const accountBirth =
    typeof account.birthYear === "number" ? account.birthYear : null;
  const accountCompare =
    account.compareWith === "men" || account.compareWith === "women"
      ? account.compareWith
      : null;
  return {
    ...rideSettings(library, account),
    weightKg:
      accountWeight ?? (library.riderWeightSet ? library.riderWeight : null),
    birthYear: accountBirth ?? library.birthYear ?? null,
    compareWith: accountCompare ?? library.compareWith ?? null,
    startingForm: library.startingForm,
  };
}

export function useRiderSettings(library: Library) {
  return riderSettings(library, {});
}
