import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import * as accountSettings from "./accountSettings.js";

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status });
const asked: typeof fetch = async () =>
  json({ settings: [{ key: "seasonPlanAsked", value: true, at: 1 }] });

describe("1757 the account remembers the season ask", () => {
  it("1757-S2 fetchAccountSettings returns seasonPlanAsked", async () => {
    expect(await accountSettings.fetchAccountSettings(asked, "tok")).toEqual({
      seasonPlanAsked: true,
    });
  });
  it("1757-S3 seasonPlanAskDue is true until asked or a plan is held", () => {
    const due = (v: object) => accountSettings.seasonPlanAskDue?.(v);
    expect([
      due({}),
      due({ seasonPlanAsked: true }),
      due({ seasonPlan: { holdFitness: 70, goals: [] } }),
      due({ seasonPlan: "x" }),
    ]).toEqual([true, false, false, true]);
  });
  it("1757-S4 an asked flag alone is not held settings but is cached", async () => {
    const client = new QueryClient();
    expect(
      await accountSettings.accountHoldsSettings?.(
        client,
        async () => "tok",
        asked,
      ),
    ).toBe(false);
    expect(client.getQueryData(["settings"])).toEqual({
      seasonPlanAsked: true,
    });
  });
});
