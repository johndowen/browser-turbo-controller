import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  renameSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const FIXTURE_PROJECT = "factory/fixture-project";

export function fixtureFile(rel) {
  const inTree = join(FIXTURE_PROJECT, rel);
  return existsSync(inTree) ? inTree : rel;
}

export function shippedFixtureFile(rel) {
  const path = fixtureFile(rel);
  if (!existsSync(path))
    throw new Error(
      `${rel} is not shipped in the built tree's fixture project`,
    );
  return path;
}

export function assembleProject({ tree, dest }) {
  cpSync(tree, dest, {
    recursive: true,
    filter: (src) => !/(?:^|[\\/])node_modules$/.test(src),
  });
  const fixture = join(dest, FIXTURE_PROJECT);
  cpSync(fixture, dest, { recursive: true });
  rmSync(fixture, { recursive: true, force: true });
  if (existsSync(join(dest, "gitignore")))
    renameSync(join(dest, "gitignore"), join(dest, ".gitignore"));
  if (existsSync(join(tree, "node_modules")))
    symlinkSync(join(tree, "node_modules"), join(dest, "node_modules"));
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")),
  );
  for (const args of [
    ["init", "-q"],
    ["add", "-A"],
  ])
    execFileSync("git", args, { cwd: dest, env });
  return dest;
}

export function runTreeTests({ tree, tests, env = process.env }) {
  const dest = mkdtempSync(join(tmpdir(), "factory-tree-test-"));
  try {
    assembleProject({ tree, dest });
    const bin = join(dest, "node_modules/.bin/tsx");
    const r = spawnSync(bin, ["--test", ...tests], {
      cwd: dest,
      stdio: "inherit",
      env,
    });
    return r.status ?? 1;
  } finally {
    rmSync(dest, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const tree = resolve(fileURLToPath(new URL("../../../", import.meta.url)));
  process.exit(runTreeTests({ tree, tests: process.argv.slice(2) }));
}
