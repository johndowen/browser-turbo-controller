import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WelcomeScreen } from "./WelcomeScreen.js";

const noop = () => undefined;

describe("Welcome screen", () => {
  it("says what the app does and offers one primary choice plus one secondary", () => {
    const html = renderToStaticMarkup(
      <WelcomeScreen onSetUp={noop} onLookAround={noop} />,
    );
    expect(html).toContain("Build a Workout");
    expect(html).toContain("Set me up");
    expect(html).toContain("Look around first");
    expect(html.match(/btn-primary/g)).toHaveLength(1);
  });
});
