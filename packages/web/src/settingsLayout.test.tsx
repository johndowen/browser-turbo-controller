import { readFileSync } from "node:fs";
import { Library, memoryLibraryStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SettingsScreen } from "./SettingsScreen.js";
import { SetupFlow } from "./SetupFlow.js";

const css = readFileSync(new URL("./forms.css", import.meta.url), "utf8");
const library = await Library.open(memoryLibraryStore(), () => "id");
const settings = renderToStaticMarkup(
  <SettingsScreen
    library={library}
    rideFiles={null}
    onChange={() => undefined}
    onBack={() => undefined}
    onRunSetup={() => undefined}
    onDataChanged={() => undefined}
  />,
);
const setup = renderToStaticMarkup(
  <SetupFlow library={library} onDone={() => undefined} />,
);

describe("Settings layout", () => {
  it("has Rider, Appearance, Integrations and Data as cards in one centred column", () => {
    for (const name of ["Rider", "Appearance", "Integrations", "Data"])
      expect(settings).toMatch(
        new RegExp(`<section class="card"[^>]*><h3[^>]*>${name}</h3>`),
      );
    expect(settings).toContain("settings__column");
    expect(css).toMatch(/\.settings\s*\{[^}]*margin:\s*0 auto/);
  });

  it("puts every label above its field", () => {
    expect(css).toMatch(/\.field__label\s*\{[^}]*flex-direction:\s*column/);
    for (const name of [
      "FTP",
      "Weight",
      "Threshold Heart Rate",
      "Fitness",
      "Fatigue",
      "As of",
      "intervals.icu athlete ID",
      "API key",
    ]) {
      expect(settings).toMatch(
        new RegExp(
          `<label class="field__label">${name}<span class="field__control">`,
        ),
      );
    }
  });
});

describe("first-run setup layout", () => {
  it("is a centred card with progress, heading, label-above field and a primary action", () => {
    expect(setup).toMatch(/<section[^>]*class="setup card"/);
    expect(setup).toContain("Step 1 of 4");
    expect(setup).toContain("<h2");
    expect(setup).toMatch(/<label class="field__label">FTP<span/);
    expect(setup).toMatch(
      /<button type="submit" class="btn-primary">Next<\/button>/,
    );
    expect(css).toMatch(/\.setup\s*\{[^}]*margin:[^;]*auto/);
  });
});
