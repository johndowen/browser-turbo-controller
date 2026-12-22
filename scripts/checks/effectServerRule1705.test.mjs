import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  effectServerFindings,
  effectServerProblems,
} from "./effectServerRule.mjs";
import { projectChecks, writers } from "./projectLayer.mjs";

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.name === "node_modules"
      ? []
      : e.isDirectory()
        ? walk(join(dir, e.name))
        : [join(dir, e.name)],
  );
const ctx = { list: (d) => walk(d), read: (f) => readFileSync(f, "utf8") };
const P = "packages/web/src/S.tsx";

describe("1705-S1 a server call inside an effect", () => {
  it("1705-S1 is found, but a call outside or a TanStack read is not", () => {
    expect(
      effectServerFindings(
        P,
        'useEffect(() => {\n  fetch("/api/x");\n}, []);\n',
      ),
    ).toEqual([{ path: P, line: 1 }]);
    expect(
      effectServerFindings(
        P,
        'useEffect(() => {\n  setOpen(true);\n}, []);\nfetch("/api/y");\n',
      ),
    ).toEqual([]);
    expect(
      effectServerFindings(
        P,
        'useEffect(() => {\n  void client.fetchQuery({ queryKey: ["k"] });\n}, []);\n',
      ),
    ).toEqual([]);
  });
});

describe("1705-S2 lines", () => {
  it("1705-S2 gives the line of each effect", () => {
    const src =
      'const a = 1;\nuseEffect(() => {\n  void fetchAccountRide(token)("r1");\n}, [token]);\nuseEffect(() => {\n  void fetchIncompleteCount(token);\n}, [token]);\n';
    expect(effectServerFindings(P, src).map((f) => f.line)).toEqual([2, 5]);
  });
});

describe("1705-S3 baseline", () => {
  const src = `useEffect(() => {\n  fetch("/api/x");\n}, []);\nuseEffect(() => {\n  fetch("/api/x");\n}, []);\n`;
  it("1705-S3 a count above the baseline is a problem; equal passes", () => {
    const problems = effectServerProblems([[P, src]], `${P} | 1`);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(`${P}:`);
    expect(problems[0]).toContain("TanStack");
    expect(effectServerProblems([[P, src]], `${P} | 2`)).toEqual([]);
  });
});

describe("1705-S4 this repository", () => {
  it("1705-S4 the check, writer and ledger entry exist", () => {
    const check = projectChecks.find((c) => c.name === "effect-server-calls");
    expect(check.run(ctx)).toEqual([]);
    expect(writers["--write-effect-server-baseline"](ctx)).toBe(
      readFileSync("scripts/checks/effect-server-baseline.txt", "utf8").trim(),
    );
    const entry = JSON.parse(
      readFileSync("scripts/checks/guardrails.json", "utf8"),
    );
    const list = Array.isArray(entry) ? entry : Object.values(entry).flat();
    const e = list.find((x) => x.check === "effect-server-calls");
    expect(e.kind).toBe("mechanical");
    expect(e.incident).toContain("#1688");
    expect(e.incident).toContain(
      "scripts/checks/effectServerRule1705.test.mjs",
    );
  });
});
