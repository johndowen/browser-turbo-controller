import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("react", () => ({
  useState: (v: unknown) => [v, () => {}],
  useRef: (v: unknown) => ({ current: v }),
  useEffect: (fn: () => void) => {
    fn();
  },
}));

const { useAccountFill } = await import("./accountFill.js");

afterEach(() => vi.unstubAllGlobals());

describe("1413 a device that has seen every Ride", () => {
  it("1413-S3 makes no fill request when the account has no incomplete Ride", async () => {
    const ids = ["a", "b", "c"];
    vi.stubGlobal("localStorage", {
      getItem: () => JSON.stringify(ids),
      setItem: () => {},
    });
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: unknown) => {
      urls.push(String(url));
      return Response.json({ incomplete: 0 });
    });
    useAccountFill(async () => "t", ids);
    await new Promise((r) => setImmediate(r));
    expect(urls.filter((u) => u.includes("fill"))).toEqual([]);
  });
});
