import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("1988-S1 the save-retry rule is stated as it is now", () => {
  it("1988-S1 one save-retry-rule entry with the new name and #1916, no saveWithTries name", () => {
    const raw = JSON.parse(
      readFileSync("scripts/checks/guardrails.json", "utf8"),
    );
    const list = Array.isArray(raw)
      ? raw
      : Object.values(raw).find(Array.isArray);
    const hits = list.filter((e) => e.check === "save-retry-rule");
    expect(hits).toHaveLength(1);
    expect(hits[0].name).toBe(
      "An app save sent again by itself fails the build; the app's own saves are sent once",
    );
    expect(hits[0].incident).toContain("#1916");
    expect(list.some((e) => String(e.name).includes("saveWithTries"))).toBe(
      false,
    );
  });
});
