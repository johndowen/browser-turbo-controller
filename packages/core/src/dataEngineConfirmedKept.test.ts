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
  const pushes: Note[][] = [];
  return {
    pull: async () => held,
    push: async (_k: string, r: readonly Note[]) => {
      pushes.push([...r]);
      held = [...r];
    },
    pushes,
    forget: (id: string) => {
      held = held.filter((n) => n.id !== id);
    },
  };
};
const setup = () => {
  const e = need();
  const store = e.memoryDeviceStore<Note>();
  const server = fakeServer();
  const make = () => e.createDataEngine<Note>(noteKind, store, server);
  return { make, server };
};

it("942-S1 a confirmed note is still confirmed by a new engine over the same store", async () => {
  const { make } = setup();
  const first = make();
  await first.save({ id: "a", text: "x" });
  await first.sync();
  expect(await make().isConfirmed("a")).toBe(true);
});

it("942-S2 a confirmed note changed on the device is not confirmed by a new engine", async () => {
  const { make } = setup();
  const first = make();
  await first.save({ id: "a", text: "x" });
  await first.sync();
  expect(await make().isConfirmed("a")).toBe(true);
  await first.save({ id: "a", text: "changed" });
  expect(await make().isConfirmed("a")).toBe(false);
});

it("942-S3 a note confirmed then deleted on the server is removed by a new engine's sync", async () => {
  const { make, server } = setup();
  const first = make();
  await first.save({ id: "a", text: "x" });
  await first.sync();
  server.forget("a");
  const second = make();
  await second.sync();
  expect((await second.list()).map((n) => n.id)).toEqual([]);
});
