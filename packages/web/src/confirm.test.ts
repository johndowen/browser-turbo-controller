import { afterEach, describe, expect, it, vi } from "vitest";
import { askConfirm, goBack } from "./confirm.js";

afterEach(() => vi.unstubAllGlobals());

describe("askConfirm", () => {
  it("returns the Rider's answer from the browser prompt when no dialog host is mounted", async () => {
    const confirm = vi
      .fn()
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(false);
    vi.stubGlobal("window", { confirm });
    expect(await askConfirm("Delete it?")).toBe(true);
    expect(await askConfirm("Delete it?")).toBe(false);
    expect(confirm).toHaveBeenCalledWith("Delete it?");
  });
});

describe("goBack", () => {
  it("does nothing when no screen has registered a Back handler", () => {
    expect(() => goBack()).not.toThrow();
  });
});
