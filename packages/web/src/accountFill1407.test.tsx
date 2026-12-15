import type { FitnessDay } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FitnessBody } from "./FitnessView.js";

const mod = await import("./ridesSync.js").catch(() => undefined);

const day = (n: number): FitnessDay => ({
  date: `2030-01-${String(n).padStart(2, "0")}`,
  load: 50,
  fitness: 10,
  fatigue: 10,
  form: 0,
});
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const render = (uncounted: number, fillPending: boolean) =>
  text(
    renderToStaticMarkup(
      <FitnessBody
        series={Array.from({ length: 20 }, (_, i) => day(i + 1))}
        error={null}
        onStartRide={() => {}}
        accountBests={{ bests: [], uncounted }}
        {...{ fillPending }}
      />,
    ),
  );

const serverWith = (total: number) => {
  let left = total;
  const calls: string[] = [];
  const fake: typeof fetch = async (url) => {
    calls.push(String(url));
    const limit = Number(
      new URL(String(url), "http://x").searchParams.get("limit"),
    );
    const filled = Math.min(limit, left);
    left -= filled;
    return Response.json({ ok: true, filled });
  };
  return { calls, fake, left: () => left };
};

describe("1407 fill runs on its own", () => {
  it("1407-S1 calls the fill in batches until one returns fewer than the limit", async () => {
    const server = serverWith(45);
    const done = await mod?.fillPass(async () => "token", server.fake);
    expect(done).toBe(true);
    expect(server.calls.length).toBe(3);
    expect(server.left()).toBe(0);
  });
  it("1407-S2 says figures are still being worked out instead of could not be counted", () => {
    const working = render(2, true);
    expect(working).toContain("still being worked out");
    expect(working).not.toContain("could not be counted");
    const ended = render(2, false);
    expect(ended).not.toContain("still being worked out");
    expect(ended).toContain("2 Rides could not be counted");
  });
  it("1407-S3 gives up quietly on a failed fill so it can be retried", async () => {
    const failing: typeof fetch = async () =>
      new Response("no", { status: 500 });
    expect(await mod?.fillPass(async () => "token", failing)).toBe(false);
    const broken: typeof fetch = async () => {
      throw new Error("offline");
    };
    await expect(mod?.fillPass(async () => "token", broken)).rejects.toThrow();
  });
});
