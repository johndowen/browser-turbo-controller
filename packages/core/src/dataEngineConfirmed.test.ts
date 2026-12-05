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
