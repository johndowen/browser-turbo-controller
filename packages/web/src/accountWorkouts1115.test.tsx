import "fake-indexeddb/auto";
import { onlineManager, QueryClient } from "@tanstack/react-query";
import { afterEach, expect, it } from "vitest";
import {
  handleWorkoutRecords,
  type WorkoutRecordRow,
} from "../../server/api/_lib/workoutRecords.js";
import { startBlocker } from "./PreRide.js";

const mod = await import("./accountWorkouts.js").catch(() => undefined);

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

it("1115-S5 Starter Workouts stay inside the app and a simulated start is not blocked", async () => {
  const { STARTER_WORKOUTS } = await import("@turbo/core");
  expect(STARTER_WORKOUTS.length).toBeGreaterThan(0);
  expect(startBlocker(null, true)).toBeNull();
});
