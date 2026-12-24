import {
  onlineManager,
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  type SaveAnswer,
  type StoredWorkout,
  saveWithTries,
} from "@turbo/core";
import { readAnswer } from "./accountCache.js";

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export const WORKOUT_NOT_SAVED = "Could not save the Workout.";

const ENDPOINT = "/api/records-workouts";
export const WORKOUTS_KEY = ["workouts"] as const;
export const NEEDS_CONNECTION = "Needs a connection to save";

export const saveLabel = (online: boolean): string | null =>
  online ? null : NEEDS_CONNECTION;

const isWorkout = (r: unknown): r is StoredWorkout =>
  typeof r === "object" &&
  r !== null &&
  "id" in r &&
  typeof r.id === "string" &&
  "name" in r &&
  typeof r.name === "string" &&
  "text" in r &&
  typeof r.text === "string";

export async function fetchSavedWorkouts(
  fetcher: typeof fetch,
  token: string,
): Promise<StoredWorkout[]> {
  const response = await fetcher(ENDPOINT, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(`${ENDPOINT} ${response.status}`);
  const body: unknown = await response.json();
  const list =
    typeof body === "object" && body !== null && "workouts" in body
      ? body.workouts
      : null;
  return Array.isArray(list)
    ? list
        .filter(isWorkout)
        .map((w) => ({ id: w.id, name: w.name, text: w.text }))
    : [];
}

export async function cachedWorkouts(
  dbName: string,
): Promise<readonly StoredWorkout[]> {
  const found = await readAnswer(dbName, WORKOUTS_KEY);
  return Array.isArray(found) ? found.filter(isWorkout) : [];
}

export const workoutsQuery = (fetcher: typeof fetch, token: string) => ({
  queryKey: WORKOUTS_KEY,
  queryFn: () => fetchSavedWorkouts(fetcher, token),
});

export function saveWorkoutOptions(
  client: QueryClient,
  fetcher: typeof fetch,
  token: string,
  now: () => number = Date.now,
  wait: (ms: number) => Promise<void> = pause,
) {
  return {
    networkMode: "always" as const,
    mutationFn: async (workout: StoredWorkout): Promise<void> => {
      if (!onlineManager.isOnline()) throw new Error(NEEDS_CONNECTION);
      const result = await saveWithTries<void>(
        async (): Promise<SaveAnswer<void>> => {
          const response = await fetcher(ENDPOINT, {
            method: "PUT",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ ...workout, at: now() }),
          });
          if (response.ok) return { kind: "saved", value: undefined };
          if (response.status < 500 && response.status !== 429) {
            const body: unknown = await response.json().catch(() => null);
            const reason =
              typeof body === "object" &&
              body !== null &&
              "error" in body &&
              typeof body.error === "string"
                ? body.error
                : WORKOUT_NOT_SAVED;
            return { kind: "refused", reason };
          }
          return { kind: "failed" };
        },
        { wait },
      );
      if (!result.ok)
        throw new Error(result.refused ? result.reason : WORKOUT_NOT_SAVED);
    },
    onSuccess: () => client.invalidateQueries({ queryKey: WORKOUTS_KEY }),
  };
}

export function useSavedWorkouts(
  token: (() => Promise<string | null>) | null,
): readonly StoredWorkout[] | undefined {
  return useQuery({
    queryKey: WORKOUTS_KEY,
    enabled: token !== null,
    queryFn: async () => {
      const t = await token?.();
      if (!t) throw new Error("Sign in required.");
      return fetchSavedWorkouts(fetch, t);
    },
  }).data;
}

export function useSaveWorkout(token: (() => Promise<string | null>) | null) {
  const client = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: async (workout: StoredWorkout): Promise<void> => {
      const t = await token?.();
      if (!t) throw new Error("Sign in required.");
      await saveWorkoutOptions(client, fetch, t).mutationFn(workout);
    },
    onSuccess: () => client.invalidateQueries({ queryKey: WORKOUTS_KEY }),
  });
}

export const NEEDS_CONNECTION_TO_DELETE = "Needs a connection to delete";

export const WORKOUT_NOT_DELETED = "Could not delete the Workout.";

export async function deleteAccountWorkout(
  client: QueryClient,
  fetcher: typeof fetch,
  token: string,
  id: string,
  wait: (ms: number) => Promise<void> = pause,
): Promise<void> {
  const result = await saveWithTries<void>(
    async (): Promise<SaveAnswer<void>> => {
      const response = await fetcher(
        `${ENDPOINT}?id=${encodeURIComponent(id)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (response.ok) return { kind: "saved", value: undefined };
      if (response.status < 500 && response.status !== 429) {
        const body: unknown = await response.json().catch(() => null);
        const reason =
          typeof body === "object" &&
          body !== null &&
          "error" in body &&
          typeof body.error === "string"
            ? body.error
            : WORKOUT_NOT_DELETED;
        return { kind: "refused", reason };
      }
      return { kind: "failed" };
    },
    { wait },
  );
  if (!result.ok)
    throw new Error(result.refused ? result.reason : WORKOUT_NOT_DELETED);
  await client.invalidateQueries({ queryKey: WORKOUTS_KEY });
}

export function useDeleteWorkout(token: (() => Promise<string | null>) | null) {
  const client = useQueryClient();
  return async (id: string): Promise<void> => {
    if (!onlineManager.isOnline()) throw new Error(NEEDS_CONNECTION_TO_DELETE);
    const t = await token?.();
    if (!t) throw new Error("Sign in required.");
    await deleteAccountWorkout(client, fetch, t, id);
  };
}

export function mergeWorkouts(
  device: readonly StoredWorkout[],
  account: readonly StoredWorkout[],
): readonly StoredWorkout[] {
  const ids = new Set(device.map((w) => w.id));
  return [...device, ...account.filter((a) => !ids.has(a.id))];
}
