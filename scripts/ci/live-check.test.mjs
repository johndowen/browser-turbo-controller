import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  cleanupNote,
  deleteTestUser,
  describeStopped,
  GOOGLE_LINE,
  RUN_LIMIT_MS,
  STEP_COUNT,
  STEP_LIMIT_MS,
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

test("a step that never completes produces a failure note naming that step", () => {
  const text = summarise(
    [{ name: "new Rider", ok: true }],
    cleanupNote("", false),
    { name: "returning Rider signs in" },
  );
  assert.match(text, /FAILED at step "returning Rider signs in"/);
  assert.match(text, /never completed/);
  assert.ok(!text.includes("passed.\n"));
  assert.ok(text.includes(GOOGLE_LINE));
});

test("a run with no steps does not pass", () => {
  const text = summarise([], cleanupNote("", false));
  assert.match(text, /FAILED/);
  assert.doesNotMatch(text, /check passed/);
});

test("the stopped step reports the screen, alert and last Clerk response", () => {
  const d = describeStopped({
    screen: "Account",
    alert: "Too many requests",
    lastClerk: "429 https://clerk.example/v1/client",
  });
  assert.match(d, /screen: Account/);
  assert.match(d, /alert: Too many requests/);
  assert.match(d, /429/);
});

test("the run limit is longer than the sum of the step limits", () => {
  assert.ok(RUN_LIMIT_MS > STEP_COUNT * STEP_LIMIT_MS);
});

test("the deploy workflow starts the live check after a successful deploy", () => {
  const deploy = readFileSync(".github/workflows/deploy.yml", "utf8");
  assert.match(deploy, /gh workflow run live-check\.yml/);
  assert.ok(
    deploy.indexOf("vercel@latest deploy") <
      deploy.indexOf("gh workflow run live-check.yml"),
  );
});
