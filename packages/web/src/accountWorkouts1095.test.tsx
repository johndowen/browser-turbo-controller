import "fake-indexeddb/auto";
import { onlineManager, QueryClient } from "@tanstack/react-query";
import { parseWorkout } from "@turbo/core";
import { afterEach, expect, it } from "vitest";
import {
  handleWorkoutRecords,
  type WorkoutRecordRow,
} from "../../../api/_lib/workoutRecords.js";
import { startBlocker } from "./PreRide.js";

const mod = await import("./accountWorkouts.js").catch(() => undefined);
const cache = await import("./accountCache.js");

afterEach(() => onlineManager.setOnline(true));

const NOW = 1_800_000_000_000;

const account = (initial: WorkoutRecordRow[] = []) => {
  const rows = new Map(initial.map((r) => [r.id, r]));
  const calls: string[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    const u = new URL(String(url), "http://x");
    const method = init?.method ?? "GET";
    const id = u.searchParams.get("id");
    calls.push(method);
    const reply = await handleWorkoutRecords(
      {
        method,
        authorization: new Headers(init?.headers).get("Authorization") ?? "",
        query: id === null ? {} : { id },
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
        now: NOW,
      },
      {
        auth: { verify: async (t) => (t === "tok" ? { userId: "u1" } : null) },
        db: {
          list: async () => [...rows.values()],
          put: async (_u, r) => void rows.set(r.id, r),
          remove: async (_u, id) => void rows.delete(id),
        },
      },
    );
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  };
  return { fetcher, rows, calls };
};

const row = (id: string, name: string): WorkoutRecordRow => ({
  id,
  name,
  text: "-10m 75%",
  at: NOW - 1000,
});

it("1095-S1 the screen opens online and shows the saved Workouts from the account's answer", async () => {
  const api = account([row("a", "Sweet Spot"), row("b", "Endurance")]);
  const client = new QueryClient();
  const got = await mod?.fetchSavedWorkouts(api.fetcher, "tok");
  expect(got?.map((w) => w.name)).toEqual(["Sweet Spot", "Endurance"]);
  await client.fetchQuery({
    queryKey: ["workouts"],
    queryFn: () => mod?.fetchSavedWorkouts(api.fetcher, "tok"),
  });
  expect(client.getQueryData<{ name: string }[]>(["workouts"])?.length).toBe(2);
});

it("1095-S2 a save goes straight to the account and another device sees it at its next open", async () => {
  const api = account([row("a", "Sweet Spot")]);
  const client = new QueryClient();
  const save = mod?.saveWorkoutOptions(client, api.fetcher, "tok", () => NOW);
  await save?.mutationFn?.({ id: "a", name: "Sweet Spot 2", text: "-10m 80%" });
  expect(api.rows.get("a")?.name).toBe("Sweet Spot 2");
  const other = await mod?.fetchSavedWorkouts(api.fetcher, "tok");
  expect(other?.map((w) => w.name)).toEqual(["Sweet Spot 2"]);
});

it("1095-S3 with no connection the control says it needs one, nothing is queued, and the cache still shows", async () => {
  const api = account([row("a", "Sweet Spot")]);
  const client = new QueryClient();
  client.setQueryData(["workouts"], [row("a", "Sweet Spot")]);
  onlineManager.setOnline(false);
  expect(mod?.saveLabel(onlineManager.isOnline())).toBe(
    "Needs a connection to save",
  );
  const save = mod?.saveWorkoutOptions(client, api.fetcher, "tok", () => NOW);
  expect(save?.networkMode).toBe("always");
  const failure = await save
    ?.mutationFn?.({ id: "a", name: "Changed", text: "-10m 80%" })
    .catch((e: Error) => e.message);
  expect(failure).toBe("Needs a connection to save");
  expect(api.calls).toEqual([]);
  expect(client.getMutationCache().getAll()).toEqual([]);
  expect(api.rows.get("a")?.name).toBe("Sweet Spot");
  expect(client.getQueryData<{ name: string }[]>(["workouts"])?.[0]?.name).toBe(
    "Sweet Spot",
  );
});

it("1095-S4 offline with a cached library, picking a saved Workout lets the Ride start", async () => {
  const first = new QueryClient();
  first.setQueryData(["workouts"], [row("a", "Sweet Spot")]);
  await cache
    .answerPersister("s4")
    .persistClient(cache.persistedAnswers(first));
  onlineManager.setOnline(false);
  const cached = await mod?.cachedWorkouts("s4");
  const picked = cached?.[0];
  expect(picked?.name).toBe("Sweet Spot");
  expect(startBlocker(null, true)).toBeNull();
  expect(parseWorkout(picked?.text ?? "").ok).toBe(true);
});

const noop = () => undefined;

it("1115-S1 the Workouts screen opens online and shows the account's saved Workouts through useQuery", async () => {
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { QueryClientProvider } = await import("@tanstack/react-query");
  const { Library, memoryLibraryStore } = await import("@turbo/core");
  const { AccountWorkouts } = await import("./AccountWorkouts.js").catch(
    () => ({ AccountWorkouts: undefined }),
  );
  const client = new QueryClient();
  client.setQueryData(["workouts"], [row("a", "Account Sweet Spot")]);
  const lib = await Library.open(memoryLibraryStore(), () => "w1");
  const html = AccountWorkouts
    ? renderToStaticMarkup(
        <QueryClientProvider client={client}>
          <AccountWorkouts
            library={lib}
            ftp={200}
            initialSource="mine"
            initialQuery=""
            onChange={noop}
            onRide={noop}
            onOpenSettings={noop}
          />
        </QueryClientProvider>,
      )
    : "";
  expect(html).toContain("Account Sweet Spot");
});

it("1115-S2 a save goes through useMutation to the account and invalidates the Workouts query", async () => {
  const api = account();
  const client = new QueryClient();
  client.setQueryData(["workouts"], []);
  const { MutationObserver } = await import("@tanstack/react-query");
  const options = mod?.saveWorkoutOptions(
    client,
    api.fetcher,
    "tok",
    () => NOW,
  );
  expect(typeof mod?.useSaveWorkout).toBe("function");
  if (options)
    await new MutationObserver(client, options).mutate({
      id: "n",
      name: "New",
      text: "-10m 80%",
    });
  expect(api.rows.get("n")?.name).toBe("New");
  expect(client.getQueryState(["workouts"])?.isInvalidated).toBe(true);
});

const screen = async (props: Record<string, unknown>) => {
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { Library, memoryLibraryStore } = await import("@turbo/core");
  const { WorkoutsScreen } = await import("./WorkoutsScreen.js");
  const lib = await Library.open(memoryLibraryStore(), () => "w1");
  return renderToStaticMarkup(
    <WorkoutsScreen
      library={lib}
      ftp={200}
      accountWorkouts={[row("a", "Cached One")]}
      onChange={noop}
      onRide={noop}
      onOpenSettings={noop}
      {...props}
    />,
  );
};

it("1115-S3 offline the editor's save control says it needs a connection and cached Workouts still show", async () => {
  const note = "Needs a connection to save";
  const editor = await screen({
    initialView: { kind: "edit", isNew: true },
    saveNote: note,
  });
  expect(editor).toContain(note);
  const list = await screen({
    initialSource: "mine",
    initialQuery: "",
    saveNote: note,
  });
  expect(list).toContain("Cached One");
});

it("1115-S4 offline a cached account Workout can be opened to ride and the start is not blocked", async () => {
  const html = await screen({
    initialView: { kind: "detail", source: "saved", id: "a" },
  });
  expect(html).toContain("Cached One");
  expect(html).toContain("Ride");
  expect(startBlocker(null, true)).toBeNull();
});
