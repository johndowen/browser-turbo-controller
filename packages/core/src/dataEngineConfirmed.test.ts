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
const fakeServer = () => {
  let held: Note[] = [];
  return {
    pull: async () => held,
    push: async (_k: string, r: readonly Note[]) => {
      held = [...r];
    },
  };
};
const confirmed = async (
  notes: { isConfirmed?: (id: string) => Promise<boolean> },
  id: string,
) => (notes.isConfirmed ? await notes.isConfirmed(id) : undefined);

it("930-S1 says a device-only note is not confirmed", async () => {
  const e = need();
  const notes = e.createDataEngine<Note>(
    noteKind,
    e.memoryDeviceStore<Note>(),
    fakeServer(),
  );
  await notes.save({ id: "a", text: "x" });
  expect(await confirmed(notes, "a")).toBe(false);
});

it("930-S2 says a note pushed and accepted by the server is confirmed", async () => {
  const e = need();
  const notes = e.createDataEngine<Note>(
    noteKind,
    e.memoryDeviceStore<Note>(),
    fakeServer(),
  );
  await notes.save({ id: "a", text: "x" });
  await notes.sync();
  expect(await confirmed(notes, "a")).toBe(true);
});

it("930-S3 says a confirmed note changed on the device is not confirmed", async () => {
  const e = need();
  const notes = e.createDataEngine<Note>(
    noteKind,
    e.memoryDeviceStore<Note>(),
    fakeServer(),
  );
  await notes.save({ id: "a", text: "x" });
  await notes.sync();
  await notes.save({ id: "a", text: "y" });
  expect(await confirmed(notes, "a")).toBe(false);
});

it("943-S1 keeps an unconfirmed device change over an older server copy and pushes it", async () => {
  const e = need();
  let held: Note[] = [{ id: "a", text: "old" }];
  const pushed: Note[][] = [];
  const server = {
    pull: async () => held,
    push: async (_k: string, r: readonly Note[]) => {
      pushed.push([...r]);
      held = [...r];
    },
  };
  const notes = e.createDataEngine<Note>(
    noteKind,
    e.memoryDeviceStore<Note>(),
    server,
  );
  await notes.save({ id: "a", text: "new" });
  await notes.sync();
  expect(await notes.open("a")).toEqual({ id: "a", text: "new" });
  expect(pushed.at(-1)).toEqual([{ id: "a", text: "new" }]);
});

it("943-S2 keeps a note deleted during a sync deleted and does not push it", async () => {
  const e = need();
  let answer: (r: Note[]) => void = () => undefined;
  const pushed: Note[][] = [];
  let asked: () => void = () => undefined;
  const pullAsked = new Promise<void>((r) => (asked = r));
  const server = {
    pull: () =>
      new Promise<Note[]>((r) => {
        answer = r;
        asked();
      }),
    push: async (_k: string, r: readonly Note[]) => {
      pushed.push([...r]);
    },
    delete: async () => undefined,
  };
  const notes = e.createDataEngine<Note>(
    noteKind,
    e.memoryDeviceStore<Note>({ note: [{ id: "a", text: "x" }] }),
    server,
  );
  const syncing = notes.sync();
  await pullAsked;
  await notes.delete("a");
  answer([{ id: "a", text: "x" }]);
  await syncing;
  expect(await notes.open("a")).toBeUndefined();
  expect(pushed.flat()).toEqual([]);
});
