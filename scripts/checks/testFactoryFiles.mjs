import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const globToRegExp = (glob) =>
  new RegExp(
    `^${glob
      .split("**/")
      .map((part) =>
        part
          .split("*")
          .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
          .join("[^/]*"),
      )
      .join("(?:.*/)?")}$`,
  );

export function testFactoryPatterns() {
  const script = JSON.parse(readFileSync("package.json", "utf8")).scripts[
    "test:factory"
  ];
  const words = script.split(/\s+/);
  return words
    .slice(words.indexOf("--test") + 1)
    .map((w) => w.replace(/^["']|["']$/g, ""));
}

export function testFactoryFiles() {
  const tracked = spawnSync("git", ["ls-files"], { encoding: "utf8" })
    .stdout.split("\n")
    .filter(Boolean);
  const res = testFactoryPatterns().map(globToRegExp);
  return tracked.filter((f) => res.some((re) => re.test(f)));
}
