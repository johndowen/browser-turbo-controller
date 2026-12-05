import { expect, it } from "vitest";

const engine = await import("./dataEngine.js").catch(() => undefined);

interface Note {
  id: string;
  text: string;
}
const noteKind = { name: "note", keyOf: (n: Note) => n.id };

const setup = (failPush: boolean) => {
  const e = engine;
  if (!e) throw new Error("dataEngine is missing");
  let t = 100;
  const server = {
    pull: async (): Promise<Note[]> => {
      t += 30;
      return [];
    },
    push: async () => {
      t += 20;
      if (failPush) throw new Error("down");
    },
    delete: async () => {
      t += 7;
    },
  };
  const notes = e.createDataEngine<Note>(
    noteKind,
    e.memoryDeviceStore<Note>(),
    server,
    { clock: () => t },
  );
  return notes;
};

it("933-S1 records each sync step with the duration the clock measured", async () => {
  const notes = setup(false);
  await notes.save({ id: "a", text: "hi" });
  await notes.save({ id: "b", text: "yo" });
  await notes.delete("b");
  await notes.sync();
  const timing = notes.lastSyncTiming?.();
  expect(timing).toEqual([
    { step: "outbox", outcome: "ok", durationMs: 0 },
    { step: "pull", outcome: "ok", durationMs: 30 },
    { step: "push", outcome: "ok", durationMs: 20 },
  ]);
});

it("933-S2 holds no note id and no note content in the timing record", async () => {
  const notes = setup(false);
  await notes.save({ id: "secret-id-77", text: "private words" });
  await notes.sync();
  const text = JSON.stringify(notes.lastSyncTiming?.() ?? "missing");
  expect(text).not.toContain("secret-id-77");
  expect(text).not.toContain("private words");
  expect(text).toContain("pull");
});

it("933-S3 says a failed step failed and gives its duration", async () => {
  const notes = setup(true);
  await notes.save({ id: "a", text: "hi" });
  await expect(notes.sync()).rejects.toThrow("down");
  expect(notes.lastSyncTiming?.()).toEqual([
    { step: "outbox", outcome: "ok", durationMs: 0 },
    { step: "pull", outcome: "ok", durationMs: 30 },
    { step: "push", outcome: "failed", durationMs: 20 },
  ]);
});
