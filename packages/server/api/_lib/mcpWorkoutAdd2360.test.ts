import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { SettingsDb } from "./settings.js";

type Settings = Awaited<ReturnType<SettingsDb["allSettings"]>>;

const addMod = await import("./mcpWorkoutAdd.js").catch(() => undefined);
const dbMod = await import("./db.js").catch(() => undefined);
const idc = { userId: "u1", clientId: "c1" };

const world = (count: number, ftp?: number) => {
  const added: unknown[] = [];
  const settings: Settings = { aiToolsAdd: { value: true, at: 1 } };
  if (ftp) settings.ftp = { value: ftp, at: 1 };
  const tools = addMod?.workoutAddTools(
    {
      async add(...a: unknown[]) {
        added.push(a);
      },
      async countMade() {
        return count;
      },
      async updateMade() {
        return false;
      },
      async removeMade() {
        return false;
      },
    },
    { allSettings: async () => settings },
    { get: async () => ({ name: "Claude", removed: false }) },
    () => 5000,
    () => "w-new",
  );
  const run = async (name: string, text: string) =>
    (await tools?.[0]?.run(idc, { name, text })) as
      | { ok: boolean; message?: string; value?: { durationSeconds: number } }
      | undefined;
  return { added, run, tools };
};

test("2360-S1 a Workout over 4 hours is refused", async () => {
  const w = world(0, 200);
  const r = await w.run("Long", "Long\n-4h 60%\n-1s 60%");
  assert.equal(
    r?.message,
    "A Workout from an AI tool can be at most 4 hours long.",
  );
  assert.equal(w.added.length, 0);
  const ok = await w.run("Long", "Long\n-4h 60%");
  assert.equal(ok?.value?.durationSeconds, 14400);
});

test("2360-S2 a Workout above 150% of FTP for over a minute is refused", async () => {
  const w = world(0, 200);
  const hard =
    "A Workout from an AI tool can't ask for more than 150% of FTP for over a minute.";
  for (const t of [
    "-61s 151%",
    "-31s 160%\n-30s 155%",
    "-2m ramp 155-170%",
    "-61s 301w",
  ]) {
    assert.equal((await w.run("Hard", `Hard\n${t}`))?.message, hard, t);
  }
  assert.equal(w.added.length, 0);
  for (const t of [
    "-60s 200%",
    "-61s 150%",
    "-30s 160%\n-30s 100%\n-30s 160%",
    "-61s 300w",
  ])
    assert.equal((await w.run("Hard", `Hard\n${t}`))?.ok, true, t);
  const n = world(0);
  assert.equal(
    (await n.run("Hard", "Hard\n-10m 200w"))?.message,
    "Set an FTP in btc first: a Workout in watts is checked against it.",
  );
  assert.equal((await n.run("Hard", "Hard\n-10m 80%"))?.ok, true);
});

test("2360-S3 a Rider keeps at most 20 Workouts from AI tools", async () => {
  const full = world(20, 200);
  assert.equal(
    (await full.run("Tempo", "Tempo\n-20m 85%"))?.message,
    "This Rider already has 20 Workouts from AI tools, the most btc keeps. They can remove one in btc first.",
  );
  assert.equal(full.added.length, 0);
  assert.equal(
    (await world(19, 200).run("Tempo", "Tempo\n-20m 85%"))?.ok,
    true,
  );
});

test("2360-S4 countMade counts this Rider's rows made by an AI tool", async () => {
  const pg = new PGlite();
  await pg.query(
    "create table rider_workout_records (user_id text not null, id text not null, name text not null, body text not null, at double precision not null, made_by text, made_by_name text, primary key (user_id, id))",
  );
  await pg.query(
    "insert into rider_workout_records values ('u1','w1','a','b',1,null,null),('u1','w2','a','b',1,'c1','C'),('u1','w3','a','b',1,'c2','D'),('u2','w4','a','b',1,'c1','C')",
  );
  const sql = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    let text = strings[0] ?? "";
    for (let i = 1; i < strings.length; i++) text += `$${i}${strings[i]}`;
    return (await pg.query<Record<string, unknown>>(text, values)).rows;
  };
  const db = dbMod?.neonAiWorkoutsDb?.("postgres://none", sql);
  assert.equal(await db?.countMade("u1"), 2);
});

test("2360-S5 add_workout says its limits", () => {
  assert.equal(
    world(0).tools?.[0]?.description,
    'Saves a new Workout to the signed-in Rider\'s Workouts, marked as made by this AI tool. First show the Rider the Workout and save it only once they say yes. Works only while the Rider has "Let AI tools add Workouts and plans" on in btc Settings, AI tools. At most 4 hours, never above 150% of FTP for over a minute, and at most 20 Workouts from AI tools at once.',
  );
});
