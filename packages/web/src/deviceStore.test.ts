import "fake-indexeddb/auto";
import { createDataEngine, type DeviceStore } from "@turbo/core";
import { expect, it } from "vitest";

const mod = await import("./deviceStore.js").catch(() => undefined);

interface Note {
  id: string;
  text: string;
}
const noteKind = { name: "note", keyOf: (n: Note) => n.id };
const open = async (): Promise<DeviceStore<Note>> => {
  if (!mod) throw new Error("deviceStore is missing");
  return mod.indexedDbDeviceStore<Note>("device-store-test");
};

it("945-S1 a saved note is listed by a new store over the same database", async () => {
  expect(mod).toBeDefined();
  const first = await open();
  await createDataEngine(noteKind, first).save({
    id: "a",
    text: "hello",
  });
  const second = await open();
  const listed = await createDataEngine(noteKind, second).list();
  expect(listed).toEqual([{ id: "a", text: "hello" }]);
});

it("945-S2 a confirmed note and a waiting delete survive a new store", async () => {
  expect(mod).toBeDefined();
  const first = await open();
  await first.save("note", [{ id: "b", text: "kept" }]);
  await first.confirmed?.save("note", { b: "fingerprint" });
  await first.outbox.save("note.outbox", [
    { id: "gone", failures: 2, lastTriedAt: 7 },
  ]);
  const second = await open();
  expect(await second.confirmed?.load("note")).toEqual({ b: "fingerprint" });
  expect(await second.outbox.load("note.outbox")).toEqual([
    { id: "gone", failures: 2, lastTriedAt: 7 },
  ]);
});
