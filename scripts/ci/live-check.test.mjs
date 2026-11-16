import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cleanupNote,
  deleteTestUser,
  GOOGLE_LINE,
  summarise,
  uniqueTestEmail,
} from "./live-check.mjs";

test("each run gets a unique Clerk test-mode email", () => {
  const a = uniqueTestEmail("1", 1);
  assert.match(a, /\+clerk_test@/);
  assert.notEqual(a, uniqueTestEmail("1", 2));
});

test("a failed step is named with what Clerk returned, and the Google path is declared uncovered", () => {
  const text = summarise(
    [
      { name: "new Rider", ok: true },
      { name: "returning Rider", ok: false, detail: "signed out" },
    ],
    cleanupNote("", false),
  );
  assert.match(text, /FAILED at step "returning Rider"/);
  assert.match(text, /Clerk returned: signed out/);
  assert.match(text, /left in place/);
  assert.ok(text.includes(GOOGLE_LINE));
});

test("without a secret key nothing is deleted and no request is made", async () => {
  let calls = 0;
  assert.equal(
    await deleteTestUser("a@b.c", "", async () => {
      calls++;
    }),
    false,
  );
  assert.equal(calls, 0);
});

test("with a secret key the test user is looked up and deleted, and the key is not in the note", async () => {
  const seen = [];
  const fetcher = async (url, init = {}) => {
    seen.push(`${init.method ?? "GET"} ${url}`);
    return { ok: true, json: async () => [{ id: "user_1" }] };
  };
  assert.equal(
    await deleteTestUser("a+clerk_test@b.c", "sk_test_x", fetcher),
    true,
  );
  assert.deepEqual(
    seen.map((s) => s.split(" ")[0]),
    ["GET", "DELETE"],
  );
  assert.ok(!cleanupNote("sk_test_x", true).includes("sk_test_x"));
});
