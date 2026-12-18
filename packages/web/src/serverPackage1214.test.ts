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

const webFiles = () =>
  files(join(webRoot, "src")).filter(
    (f) => !f.endsWith("serverPackage1214.test.ts"),
  );

it("1214-S2 no web test imports or reads outside packages/web", () => {
  expect(
    breaches(webFiles().map((f) => ({ f, src: readFileSync(f, "utf8") }))),
  ).toEqual([]);
});

it("1214-S3 the six importing tests use server/api/_lib and two read packages/server/api", () => {
  const all = webFiles();
  for (const [name, module] of Object.entries(sixImporters)) {
    const f = all.find((p) => p.endsWith(name));
    expect(specifiers(readFileSync(f ?? "", "utf8"))).toContain(
      `server/api/_lib/${module}.js`,
    );
  }
  for (const name of ["dayImportFit.test.tsx", "oldRideSyncRemoved.test.ts"]) {
    const src = readFileSync(join(webRoot, "src", name), "utf8");
    expect(src).toMatch(
      /packages["'], ?"server["'], ?"api|packages\/server\/api/,
    );
    expect(src).not.toMatch(/join\(\s*root\s*,\s*"api"/);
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
  expect(
    lstatSync(join(webRoot, "node_modules", "server"), {
      throwIfNoEntry: false,
    }),
  ).toBeDefined();
  const f = join(here, "notATest.ts");
  const src = 'import { x } from "server/api/_lib/settingRecords.js";';
  expect(breaches([{ f, src }])).toEqual(["notATest.ts"]);
  expect(breaches([{ f: join(here, "a.test.ts"), src }])).toEqual([]);
});

const baseCommit = (): string => {
  const hit = execFileSync(
    "git",
    ["log", "--format=%H", "--grep=^RALPH: Web tests use the server package"],
    { cwd: repoRoot, encoding: "utf8" },
  )
    .trim()
    .split("\n")[0];
  return hit ? `${hit}~1` : "HEAD";
};

const eight = [
  ...Object.keys(sixImporters),
  "dayImportFit.test.tsx",
  "oldRideSyncRemoved.test.ts",
];

it("1214-S6 the eight replaced tests differ from the base only in import and root-api path lines", () => {
  const base = baseCommit();
  for (const name of eight) {
    const rel = `packages/web/src/${name}`;
    const diff = execFileSync("git", ["diff", "-U0", base, "--", rel], {
      cwd: repoRoot,
      encoding: "utf8",
    });
    const changed = diff
      .split("\n")
      .filter((l) => /^[-+]/.test(l) && !/^(---|\+\+\+)/.test(l));
    expect(changed.length, name).toBeGreaterThan(0);
    for (const l of changed) {
      expect(l, name).toMatch(
        /api|server|rideFiles=|waiting=|commands=|^[-+]\s*(import|\} from|false,|\)|\))/,
      );
    }
    const names = (src: string) =>
      [...src.matchAll(/\b(?:it|test|describe)\(\s*["'`]([^"'`]+)/g)].map(
        (m) => m[1],
      );
    const old = execFileSync("git", ["show", `${base}:${rel}`], {
      cwd: repoRoot,
      encoding: "utf8",
    });
    expect(names(readFileSync(join(repoRoot, rel), "utf8")), name).toEqual(
      names(old),
    );
  }
});

it("1214-S7 server/api/_lib/<name>.js resolves in Vitest and web typechecks", async () => {
  const mod = await import("server/api/_lib/settingRecords.js");
  expect(Object.keys(mod).length).toBeGreaterThan(0);
  execFileSync("pnpm", ["--filter", "web", "typecheck"], {
    cwd: repoRoot,
    stdio: "pipe",
  });
}, 55000);

it("1214-S9 no web source outside tests imports server and any built file has no server code", () => {
  for (const f of webFiles().filter((p) => !isTest(p))) {
    for (const s of specifiers(readFileSync(f, "utf8"))) {
      expect(s === "server" || s.startsWith("server/"), f).toBe(false);
    }
  }
  const dist = join(webRoot, "dist");
  if (!lstatSync(dist, { throwIfNoEntry: false })) return;
  for (const f of readdirSync(dist, { recursive: true, encoding: "utf8" })) {
    if (!/\.js$/.test(f)) continue;
    const src = readFileSync(join(dist, f), "utf8");
    expect(src).not.toMatch(/settingRecords|workoutRecords|planRecords/);
  }
});

it("1214-S10 lint, dead-code and repo checks pass", () => {
  const run = (cmd: string, args: string[]) =>
    execFileSync(cmd, args, { cwd: repoRoot, stdio: "pipe" });
  run("pnpm", ["dead-code"]);
  run("pnpm", ["check:repo"]);
  run("pnpm", ["lint"]);
}, 55000);
