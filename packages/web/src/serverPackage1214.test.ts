import { execFileSync } from "node:child_process";
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..", "..", "..");
const webRoot = join(repoRoot, "packages", "web");

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return files(p);
    return /\.tsx?$/.test(e.name) ? [p] : [];
  });
}

const isTest = (f: string) => /\.test\.tsx?$/.test(f);

function specifiers(src: string): string[] {
  const out: string[] = [];
  const re = /(?:from|import)\s*\(?\s*["']([^"']+)["']/g;
  for (let m = re.exec(src); m; m = re.exec(src)) out.push(m[1] ?? "");
  return out;
}

function breaches(all: { f: string; src: string }[]): string[] {
  const bad = new Set<string>();
  for (const { f, src } of all) {
    for (const s of specifiers(src)) {
      if (s.startsWith(".") && !resolve(dirname(f), s).startsWith(webRoot))
        bad.add(f);
      if (!isTest(f) && (s === "server" || s.startsWith("server/"))) bad.add(f);
    }
    if (/join\(\s*root\s*,\s*"api"/.test(src)) bad.add(f);
  }
  return [...bad].map((f) => f.split(/[\\/]/).pop() ?? f).sort();
}

const sixImporters: Record<string, string> = {
  "accountPlans1096.test.tsx": "planRecords",
  "accountSettings1097.test.tsx": "settingRecords",
  "accountWorkouts1095.test.tsx": "workoutRecords",
  "accountWorkouts1115.test.tsx": "workoutRecords",
  "settingsSync1128.test.ts": "settingRecords",
  "startingFitness1169.test.tsx": "settingRecords",
};

it("1214-S1 there is no api entry at the workspace root", () => {
  expect(lstatSync(join(repoRoot, "api"), { throwIfNoEntry: false })).toBe(
    undefined,
  );
  expect(
    execFileSync("git", ["ls-files", "api"], {
      cwd: repoRoot,
      encoding: "utf8",
    }),
  ).toBe("");
});

it("1214-S2 and S3 no web file leaves packages/web, reads root api or imports server outside tests", () => {
  const all = files(join(webRoot, "src")).filter(
    (f) => !f.endsWith("serverPackage1214.test.ts"),
  );
  expect(
    breaches(all.map((f) => ({ f, src: readFileSync(f, "utf8") }))),
  ).toEqual([]);
  for (const [name, module] of Object.entries(sixImporters)) {
    const f = all.find((p) => p.endsWith(name));
    expect(specifiers(readFileSync(f ?? "", "utf8"))).toContain(
      `server/api/_lib/${module}.js`,
    );
  }
});

it("1214-S4 web lists server as a workspace dev dependency only", () => {
  const pkg: {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  } = JSON.parse(readFileSync(join(webRoot, "package.json"), "utf8"));
  expect(pkg.devDependencies?.server).toBe("workspace:*");
  expect(pkg.dependencies?.server).toBeUndefined();
  const lock = readFileSync(join(repoRoot, "pnpm-lock.yaml"), "utf8");
  expect(lock).toMatch(
    /packages\/web:[\s\S]*?devDependencies:[\s\S]*?\n {6}server:\n {8}specifier: workspace:\*\n {8}version: link:\.\.\/server/,
  );
});

it("1214-S5 a non-test file importing server is a breach", () => {
  const f = join(here, "notATest.ts");
  const src = 'import { x } from "server/api/_lib/settingRecords.js";';
  expect(breaches([{ f, src }])).toEqual(["notATest.ts"]);
  expect(breaches([{ f: join(here, "a.test.ts"), src }])).toEqual([]);
});
