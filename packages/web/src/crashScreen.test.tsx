import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CrashBoundary, CrashScreen } from "./CrashScreen.js";

describe("crash screen", () => {
  const html = renderToStaticMarkup(<CrashScreen />);
  it("says something went wrong with one primary Reload button", () => {
    expect(html).toContain("Something went wrong");
    expect(html.match(/btn--primary/g)).toHaveLength(1);
    expect(html).toContain("Reload");
    expect(html.match(/<button/g)).toHaveLength(1);
  });
  it("switches to the fallback when a render crashes", () => {
    expect(CrashBoundary.getDerivedStateFromError()).toEqual({ crashed: true });
  });
});
