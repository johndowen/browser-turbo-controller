import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";

const root = join(import.meta.dirname, "..", "..");
const apiFiles = () =>
  readdirSync(join(root, "api")).filter((f) => f.endsWith(".ts"));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (name === "node_modules" || name === "dist") return [];
    if (statSync(p).isDirectory()) return sourceFiles(p);
    return /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name) ? [p] : [];
  });
}

it("1109-S1 at most 12 .ts files sit directly inside api/", () => {
  assert.ok(apiFiles().length <= 12);
});

it("1109-S2 removed routes are gone and every called or cron route keeps its file", () => {
  for (const gone of ["plans", "settings", "workouts"]) {
    assert.equal(existsSync(join(root, "api", `${gone}.ts`)), false);
  }
  const names = new Set<string>();
  for (const f of sourceFiles(join(root, "packages", "web", "src"))) {
    for (const m of readFileSync(f, "utf8").matchAll(
      /(?<![./a-z])\/api\/([a-z][a-z-]*)/g,
    )) {
      if (m[1]) names.add(m[1]);
    }
  }
  const vercel: { crons?: { path: string }[] } = JSON.parse(
    readFileSync(join(root, "vercel.json"), "utf8"),
  );
  for (const c of vercel.crons ?? []) names.add(c.path.replace("/api/", ""));
  assert.ok(names.size > 0);
  for (const n of names) {
    assert.ok(existsSync(join(root, "api", `${n}.ts`)), n);
  }
});
