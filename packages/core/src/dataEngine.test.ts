import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const engine = await import("./dataEngine.js").catch(() => undefined);

interface Note {
  id: string;
  text: string;
}
const noteKind = { name: "note", keyOf: (n: Note) => n.id };
const need = () => {
  if (!engine) throw new Error("dataEngine is missing");
  return engine;
};

it("928-S1 lists and opens the saved note", async () => {
  const e = need();
  const notes = e.createDataEngine<Note>(noteKind, e.memoryDeviceStore<Note>());
  await notes.save({ id: "a", text: "hi" });
  expect(await notes.list()).toEqual([{ id: "a", text: "hi" }]);
  expect(await notes.open("a")).toEqual({ id: "a", text: "hi" });
});

it("928-S2 lists one note, the last saved", async () => {
  const e = need();
  const notes = e.createDataEngine<Note>(noteKind, e.memoryDeviceStore<Note>());
  await notes.save({ id: "a", text: "first" });
  await notes.save({ id: "a", text: "last" });
  expect(await notes.list()).toEqual([{ id: "a", text: "last" }]);
});

it("928-S3 returns notes already in the store", async () => {
  const e = need();
  const store = e.memoryDeviceStore<Note>({
    note: [{ id: "x", text: "old" }],
  });
  const notes = e.createDataEngine<Note>(noteKind, store);
  expect(await notes.list()).toEqual([{ id: "x", text: "old" }]);
});

it("928-S4 imports nothing outside core and names no Rider data", () => {
  const src = readFileSync(new URL("./dataEngine.ts", import.meta.url), "utf8");
  expect(src).not.toMatch(/packages\/web|@turbo\/web/);
  expect(src).not.toMatch(
    /localStorage|indexedDB|sessionStorage|fetch\(|XMLHttpRequest|WebSocket/,
  );
  expect(src).not.toMatch(/ride|workout|plan|setting/i);
});

const fakeServer = (initial: Note[], failPull = false) => {
  let held = [...initial];
  const calls: string[] = [];
  return {
    calls,
    held: () => held,
    pull: async () => {
      calls.push("pull");
      if (failPull) throw new Error("down");
      return held;
    },
    push: async (_k: string, r: readonly Note[]) => {
      calls.push("push");
      held = [...r];
    },
  };
};
const byId = (a: Note, b: Note) => a.id.localeCompare(b.id);

it("929-S1 syncs both notes to device and server, pulling before pushing", async () => {
  const e = need();
  const server = fakeServer([{ id: "s", text: "server" }]);
  const store = e.memoryDeviceStore<Note>();
  const notes = e.createDataEngine<Note>(noteKind, store, server);
  await notes.save({ id: "d", text: "device" });
  await notes.sync();
  const both = [
    { id: "d", text: "device" },
    { id: "s", text: "server" },
  ];
  expect([...(await notes.list())].sort(byId)).toEqual(both);
  expect([...server.held()].sort(byId)).toEqual(both);
  expect(server.calls).toEqual(["pull", "push"]);
});

it("929-S2 lets the kind's merge decide a note changed on both sides", async () => {
  const e = need();
  const server = fakeServer([{ id: "a", text: "server" }]);
  const store = e.memoryDeviceStore<Note>();
  const kind = {
    ...noteKind,
    merge: (d: Note, s: Note) => ({ id: d.id, text: `${d.text}+${s.text}` }),
  };
  const notes = e.createDataEngine<Note>(kind, store, server);
  await notes.save({ id: "a", text: "device" });
  await notes.sync();
  const result = [{ id: "a", text: "device+server" }];
  expect(await notes.list()).toEqual(result);
  expect(server.held()).toEqual(result);
});

it("929-S3 pushes nothing and keeps device notes when the pull fails", async () => {
  const e = need();
  const server = fakeServer([{ id: "s", text: "server" }], true);
  const store = e.memoryDeviceStore<Note>();
  const notes = e.createDataEngine<Note>(noteKind, store, server);
  await notes.save({ id: "d", text: "device" });
  await notes.sync().catch(() => undefined);
  expect(server.calls).toEqual(["pull"]);
  expect(await notes.list()).toEqual([{ id: "d", text: "device" }]);
});
