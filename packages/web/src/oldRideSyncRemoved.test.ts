import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const root = join(__dirname, "..", "..", "..");

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory())
      return e.name === "node_modules" || e.name === "dist"
        ? []
        : sourceFiles(p);
    return /\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)
      ? [p]
      : [];
  });

it("980-S1 the old Ride sync and the /api/rides endpoint no longer exist", () => {
  expect(existsSync(join(root, "packages", "server", "api", "rides.ts"))).toBe(
    false,
  );
  const code = [
    ...sourceFiles(join(root, "packages", "server", "api")),
    ...sourceFiles(join(root, "packages")),
  ]
    .map((f) => readFileSync(f, "utf8"))
    .join("\n");
  expect(code).not.toMatch(/\bclass RideSync\b/);
  expect(code).not.toMatch(/\bclass ImportedRideSync\b/);
  expect(code).not.toMatch(/\bhandleRides\b/);
  expect(code).not.toMatch(/\/api\/rides\b/);
});
