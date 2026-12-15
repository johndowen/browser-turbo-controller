import { Library, memoryLibraryStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { SettingsScreen } from "./SettingsScreen.js";

it("1369-S3 the delete control says it deletes this device's data, not all data", async () => {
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
  expect(html).toContain("Delete this device&#x27;s data");
  expect(html).not.toContain("Delete all data");
});
