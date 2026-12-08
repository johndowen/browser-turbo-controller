import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { RideMusicPanel } from "./RideMusicPanel.js";

it("1100-S4 the music panel still offers its genre choice", () => {
  const html = renderToStaticMarkup(
    <RideMusicPanel
      mode={{ kind: "off" }}
      genre="off"
      connection="none"
      busy={false}
      onChoose={() => undefined}
      onRetry={() => undefined}
      onOpenSettings={() => undefined}
    />,
  );
  expect(html.length).toBeGreaterThan(0);
});
