import { describe, expect, it } from "vitest";

const mod = await import("./ridesSync.js").catch(() => undefined);

describe("1413 the account says whether a fill is needed", () => {
  it("1413-S2 reads the count of incomplete Rides from the account", async () => {
    const urls: string[] = [];
    const fake: typeof fetch = async (url) => {
      urls.push(String(url));
      return Response.json({ incomplete: 2 });
    };
    expect(await mod?.fetchIncompleteCount(async () => "t", fake)).toBe(2);
    expect(urls).toEqual(["/api/records-rides?incomplete=1"]);
  });
  it("1413-S2 gives null when the account cannot answer", async () => {
    const fake: typeof fetch = async () => new Response("no", { status: 500 });
    expect(await mod?.fetchIncompleteCount(async () => "t", fake)).toBeNull();
  });
});
