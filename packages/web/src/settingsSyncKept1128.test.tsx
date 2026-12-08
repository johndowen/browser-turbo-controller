import { Library, memoryLibraryStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { SettingsScreen } from "./SettingsScreen.js";

it("1128-S3 the Settings screen still renders Rider profile and Connections from the device Library", async () => {
  const library = await Library.open(memoryLibraryStore(), () => "id");
  const html = renderToStaticMarkup(
    <SettingsScreen
      library={library}
      rideFiles={null}
      onChange={() => undefined}
      onBack={() => undefined}
      onRunSetup={() => undefined}
      onDataChanged={() => undefined}
    />,
  );
  expect(html).toContain("Rider profile");
  expect(html).toContain("Connections");
});
