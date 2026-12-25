import { Library, memoryLibraryStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { SettingsScreen } from "./SettingsScreen.js";

it("1482-S1 Settings has no Delete this device", async () => {
  const library = await Library.open(memoryLibraryStore(), () => "id");
  const html = renderToStaticMarkup(
    <SettingsScreen
      library={library}
      commands={null}
      onChange={() => undefined}
      onBack={() => undefined}
      onRunSetup={() => undefined}
      onDataChanged={() => undefined}
    />,
  );
  expect(html).not.toContain("Delete this device");
});

it("1482-S3 SettingsScreen and App carry no deviceSearch or onForgetRemote", async () => {
  const { readFileSync } = await import("node:fs");
  const dir = new URL(".", import.meta.url);
  const screen = readFileSync(new URL("SettingsScreen.tsx", dir), "utf8");
  const app = readFileSync(new URL("App.tsx", dir), "utf8");
  expect(screen).not.toContain("deviceSearch");
  expect(screen).not.toContain("onForgetRemote");
  const el = app.slice(app.indexOf("<AccountSettings"));
  const tag = el.slice(0, el.indexOf("/>"));
  expect(tag).not.toContain("deviceSearch=");
  expect(tag).not.toContain("onForgetRemote=");
});
