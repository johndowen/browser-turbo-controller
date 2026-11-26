import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";

const SKIPPED_DIRS = new Set([
  "node_modules",
  ".git",
  ".next",
  "dist",
  "shots",
]);

const walk = (root: string, dir: string): string[] =>
  readdirSync(`${root}/${dir}`, { withFileTypes: true }).flatMap((entry) => {
    const path = dir ? `${dir}/${entry.name}` : entry.name;
    if (!entry.isDirectory()) return [path];
    return SKIPPED_DIRS.has(entry.name) ? [] : walk(root, path);
  });

const withoutGitEnv = (): NodeJS.ProcessEnv =>
  Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")),
  );

export const trackedFiles = (root = "."): string[] => {
  try {
    return execFileSync("git", ["ls-files"], {
      cwd: root,
      env: withoutGitEnv(),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    })
      .split("\n")
      .filter((file) => file !== "");
  } catch {
    return walk(root, "");
  }
};
