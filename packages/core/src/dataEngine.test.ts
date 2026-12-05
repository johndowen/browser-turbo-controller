import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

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

describe("928 data engine", () => {
  it("928-S1 lists and opens the saved note", async () => {
    const e = need();
    const notes = e.createDataEngine<Note>(
      noteKind,
      e.memoryDeviceStore<Note>(),
    );
    await notes.save({ id: "a", text: "hi" });
    expect(await notes.list()).toEqual([{ id: "a", text: "hi" }]);
    expect(await notes.open("a")).toEqual({ id: "a", text: "hi" });
  });

  it("928-S2 lists one note, the last saved", async () => {
    const e = need();
    const notes = e.createDataEngine<Note>(
      noteKind,
      e.memoryDeviceStore<Note>(),
    );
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
    const src = readFileSync(
      new URL("./dataEngine.ts", import.meta.url),
      "utf8",
    );
    expect(src).not.toMatch(/packages\/web|@turbo\/web/);
    expect(src).not.toMatch(
      /localStorage|indexedDB|sessionStorage|fetch\(|XMLHttpRequest|WebSocket/,
    );
    expect(src).not.toMatch(/ride|workout|plan|setting/i);
  });
});
