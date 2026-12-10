import assert from "node:assert/strict";
import { test } from "node:test";
import type { Auth } from "./auth.js";
import type { Db } from "./db.js";
import { whoAmI } from "./me.js";

const auth: Auth = {
  verify: async (t) => (t === "good" ? { userId: "user_1" } : null),
};
const db: Db = {
  touchRider: async () => ({ createdAt: "2026-11-15T00:00:00.000Z" }),
};

test("a request without a token is refused", async () => {
  assert.equal((await whoAmI(undefined, { auth, db })).status, 401);
});

test("a request with an invalid or expired token is refused", async () => {
  assert.equal((await whoAmI("Bearer bad", { auth, db })).status, 401);
  assert.equal((await whoAmI("good", { auth, db })).status, 401);
});

test("a valid token returns the Rider's identity from the database", async () => {
  const r = await whoAmI("Bearer good", { auth, db });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, {
    userId: "user_1",
    since: "2026-11-15T00:00:00.000Z",
  });
});

test("the database being down is reported, not leaked", async () => {
  const down: Db = {
    touchRider: async () => {
      throw new Error("secret dsn");
    },
  };
  const r = await whoAmI("Bearer good", { auth, db: down });
  assert.equal(r.status, 503);
  assert.ok(!JSON.stringify(r.body).includes("secret"));
});
