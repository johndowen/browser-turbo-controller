import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RideMusicPanel, type RideMusicPanelProps } from "./RideMusicPanel.js";

const noop = () => undefined;
const render = (over: Partial<RideMusicPanelProps>) =>
  renderToStaticMarkup(
    <RideMusicPanel
      mode={{ kind: "off" }}
      genre="off"
      connection="ready"
      busy={false}
      onChoose={noop}
      onRetry={noop}
      onOpenSettings={noop}
      {...over}
    />,
  );

describe("Ride music panel", () => {
  it("says music is off, why, and offers to start it", () => {
    const html = render({});
    expect(html).toContain("Music off");
    expect(html).toContain("No genre is chosen.");
    expect(html).toContain("Start music");
  });
  it("says which genre is playing and offers to change it", () => {
    const html = render({ mode: { kind: "on" }, genre: "rock" });
    expect(html).toContain("Music on: Rock");
    expect(html).toContain("Change genre");
  });
  it("shows a persistent problem with the reason and a retry", () => {
    const html = render({
      mode: { kind: "stopped", reason: "Spotify could not be reached." },
      genre: "rock",
    });
    expect(html).toContain("Spotify could not be reached.");
    expect(html).toContain("Try again");
    expect(html).toContain("Dismiss");
  });
  it("sends the Rider to connect a service when none is connected", () => {
    const html = render({ connection: "not-connected" });
    expect(html).toContain("No music service is connected.");
    expect(html).toContain("Connect a Music Service");
  });
  it("shows that music is starting", () => {
    expect(render({ busy: true })).toContain("Starting music…");
  });
});
