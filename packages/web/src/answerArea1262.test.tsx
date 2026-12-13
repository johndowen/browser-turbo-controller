import "fake-indexeddb/auto";
import { QueryClient } from "@tanstack/react-query";
import { expect, it } from "vitest";

const mod = await import("./accountCache.js").catch(() => undefined);
const dbA = "browser-turbo-controller-answers@a";
const dbB = "browser-turbo-controller-answers@b";

const clientWith = (tag: string) => {
  const c = new QueryClient();
  c.setQueryData(["calendar"], { tag, k: "cal" });
  c.setQueryData(["fitness"], { tag, k: "fit" });
  c.setQueryData(["settings"], { tag, k: "set" });
  return c;
};
const save = async (c: QueryClient, db: string) => {
  await mod?.answerPersister(db).persistClient(mod.persistedAnswers(c));
};
const tags = (c: QueryClient) =>
  c
    .getQueryCache()
    .getAll()
    .map((q) => JSON.stringify(q.state.data) ?? "none")
    .sort();

it("1262-S1 restoring for area b brings none of area a's answers", async () => {
  expect(mod?.answerDbName?.("a")).toBe(dbA);
  expect(mod?.answerDbName?.("b")).toBe(dbB);
  await save(clientWith("a"), dbA);
  const b = new QueryClient();
  await mod?.restoreAnswers(b, dbB);
  expect(tags(b)).toEqual([]);
  const a = new QueryClient();
  await mod?.restoreAnswers(a, dbA);
  expect(tags(a)).toEqual(tags(clientWith("a")));
});

it("1262-S2 changing the area clears area a before area b's answers arrive", async () => {
  const c = clientWith("a");
  await save(clientWith("a"), dbA);
  await save(clientWith("b"), dbB);
  let sawA = false;
  const watch = () => {
    if (tags(c).some((t) => t.includes('"tag":"a"'))) sawA = true;
  };
  const unsub = c.getQueryCache().subscribe(watch);
  await mod?.changeAnswerArea?.(c, "b");
  unsub();
  expect(mod?.changeAnswerArea).toBeTypeOf("function");
  expect(sawA).toBe(false);
  expect(tags(c)).toEqual(tags(clientWith("b")));
});

it("1262-S3 after the change, saved answers go to area b only", async () => {
  await save(clientWith("a"), dbA);
  await save(clientWith("b"), dbB);
  const c = new QueryClient();
  await mod?.changeAnswerArea?.(c, "b");
  c.setQueryData(["calendar"], { tag: "new", k: "cal" });
  const target = mod?.answerDbName?.("b");
  expect(target).toBe(dbB);
  await save(c, target ?? "wrong");
  const a = new QueryClient();
  await mod?.restoreAnswers(a, dbA);
  expect(tags(a)).toEqual(tags(clientWith("a")));
  const b = new QueryClient();
  await mod?.restoreAnswers(b, dbB);
  expect(JSON.stringify(b.getQueryData(["calendar"]))).toContain("new");
});

it("1262-S4 docs/storage.md names the per-area database", async () => {
  const { readFileSync } = await import("node:fs");
  const doc = readFileSync(
    new URL("../../../docs/storage.md", import.meta.url),
    "utf8",
  );
  expect(doc).toContain("`browser-turbo-controller-answers@<area>`");
});
