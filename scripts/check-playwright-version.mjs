import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const dockerfile = readFileSync(
  createRequire(import.meta.url).resolve(
    "@johndowen/software-factory/image/node.Dockerfile",
  ),
  "utf8",
);

const versions = {
  "@playwright/test (package.json)": pkg.devDependencies["@playwright/test"],
  "playwright-core (package.json)": pkg.devDependencies["playwright-core"],
  "PLAYWRIGHT_VERSION (the factory package's node.Dockerfile)":
    /^ARG PLAYWRIGHT_VERSION=(\S+)/m.exec(dockerfile)?.[1],
};

const exact = /^\d+\.\d+\.\d+$/;
const values = Object.values(versions);
if (!values.every((v) => v && exact.test(v)) || new Set(values).size !== 1) {
  console.error("Playwright must be one exact version everywhere:");
  for (const [where, version] of Object.entries(versions)) {
    console.error(`  ${where}: ${version ?? "missing"}`);
  }
  process.exit(1);
}
