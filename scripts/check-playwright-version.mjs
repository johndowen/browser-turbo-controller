// Fails when the Playwright version differs between package.json and the
// sandbox image. A browser installed at one version cannot run tests from
// another, and the mismatch only shows up as a confusing launch error.
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const dockerfile = readFileSync(".sandcastle/Dockerfile", "utf8");

const versions = {
  "@playwright/test (package.json)": pkg.devDependencies["@playwright/test"],
  "playwright-core (package.json)": pkg.devDependencies["playwright-core"],
  "PLAYWRIGHT_VERSION (.sandcastle/Dockerfile)":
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
