import { readFileSync } from "node:fs";
import {
  AppleMusicAccount,
  fakeAppleMusicLink,
  fakeSpotifyLink,
  Library,
  memoryAppleMusicTokenStore,
  memoryLibraryStore,
  memoryMusicSourceStore,
  memoryRideFileStore,
  memoryTokenStore,
  SpotifyAccount,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SettingsScreen } from "./SettingsScreen.js";
import { SetupFlow } from "./SetupFlow.js";
import { rideCommandsFrom } from "./waitingRides.js";

const css = readFileSync(new URL("./forms.css", import.meta.url), "utf8");
const library = await Library.open(memoryLibraryStore(), () => "id");
const settings = renderToStaticMarkup(
  <SettingsScreen
    library={library}
    commands={null}
    onChange={() => undefined}
    onBack={() => undefined}
    onRunSetup={() => undefined}
    onDataChanged={() => undefined}
  />,
);
const setup = renderToStaticMarkup(
  <SetupFlow library={library} onDone={() => undefined} />,
);

describe("Settings privacy statement", () => {
  it("says what is stored, who sees it, that nothing is sold, and how long it is kept", () => {
    const text = settings.replace(/<[^>]+>/g, " ");
    for (const part of [
      "What is stored",
      "sign-in service",
      "database host",
      "file host",
      "Owner",
      "Nothing is sold or shared",
      "30 days",
      "backups age out",
      "Delete my account and data",
    ])
      expect(text).toContain(part);
  });
});

describe("Settings layout", () => {
  it("has Profile, Appearance, Connections and Data as collapsible sections in one centred column", () => {
    for (const name of ["Profile", "Appearance", "Connections", "Data"])
      expect(settings).toMatch(
        new RegExp(
          `<details class="card section"[^>]*><summary class="section__title"><h3>${name}</h3></summary>`,
        ),
      );
    expect(settings).toContain("settings__column");
    expect(css).toMatch(/\.settings\s*\{[^}]*margin:\s*0 auto/);
  });

  it("keeps the Ride History link to the manual upload page", () => {
    const history = readFileSync(
      new URL("./rideActions.tsx", import.meta.url),
      "utf8",
    );
    expect(history).toContain("https://www.strava.com/upload/select");
  });

  it("does not describe an upload to Strava", () => {
    expect(settings).not.toMatch(/Strava/i);
  });

  it("explains Connections and keeps Upload and Import as action names", () => {
    expect(settings).toMatch(/Upload sends Rides you\s+finish/);
    expect(settings).toContain("Import brings Outdoor Rides in");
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
    expect(setup).toMatch(/<section[^>]*class="card setup"/);
    expect(setup).toContain("Step 1 of 4");
    expect(setup).toContain("<h2");
    expect(setup).toMatch(/<label class="field__label">FTP<span/);
    expect(setup).toMatch(
      /<button type="submit" class="btn btn--primary">Next<\/button>/,
    );
    expect(css).toMatch(/\.setup\s*\{[^}]*margin:[^;]*auto/);
  });
});

describe("Settings Spotify entry", () => {
  it("shows Spotify under Connections with status and Connect", () => {
    expect(settings).toContain('aria-label="Spotify"');
    expect(settings).toContain("Not connected");
    expect(settings).toContain("Connect Spotify");
    expect(settings).toContain("Needs Spotify Premium");
  });

  it("offers the suggested playlists plainly, never creating them unasked", () => {
    const connection = readFileSync(
      new URL("./SpotifyConnection.tsx", import.meta.url),
      "utf8",
    );
    expect(connection).toContain("Add suggested playlists");
    expect(connection).toContain("private playlists in your account");
    expect(connection).toContain("onClick={addPlaylists}");
  });
});

describe("Settings primary action", () => {
  it("has no Save button, because the profile saves as the Rider types", () => {
    expect(settings).not.toMatch(/>\s*Save\s*</);
    expect(settings).not.toContain("btn--primary");
  });
});

describe("Settings Apple Music entry", () => {
  it("shows Apple Music beside Spotify, not connected, with Connect", () => {
    expect(settings).toContain('aria-label="Apple Music"');
    expect(settings).toContain("Connect Apple Music");
    expect(settings).toContain("Needs an Apple Music subscription");
    expect(settings).toContain("Connecting it disconnects Spotify");
  });

  it("when connected, offers Disconnect and the Music Sources, with no playlists to add", () => {
    const connected = renderToStaticMarkup(
      <SettingsScreen
        library={library}
        commands={null}
        onChange={() => undefined}
        onBack={() => undefined}
        onRunSetup={() => undefined}
        onDataChanged={() => undefined}
        spotify={new SpotifyAccount(fakeSpotifyLink(), memoryTokenStore())}
        musicSources={memoryMusicSourceStore()}
        appleMusic={
          new AppleMusicAccount(
            fakeAppleMusicLink(),
            memoryAppleMusicTokenStore("music-user"),
          )
        }
        appleMusicSources={memoryMusicSourceStore()}
      />,
    );
    const apple =
      connected.match(/<section[^>]*aria-label="Apple Music"[\s\S]*$/)?.[0] ??
      "";
    expect(apple).toContain("Disconnect Apple Music");
    expect(apple).toContain('aria-label="Music"');
    expect(apple).toContain("Suggested tracks");
    expect(apple).toContain("Apple Music playlist link");
    expect(apple).not.toContain("Add suggested playlists");
    expect(connected).toContain("Connect Spotify");
  });
});

describe("Settings has no Help", () => {
  it("renders no Help control, ? button or Got it hint", () => {
    expect(settings).not.toMatch(/Help/);
    expect(settings).not.toMatch(/Got it/);
    expect(settings).not.toMatch(/>\?</);
  });
});

describe("2020 Settings has no backup and restore", () => {
  it("2020-S1 the Data section offers Import FIT files and no backup or restore", () => {
    const markup = renderToStaticMarkup(
      <SettingsScreen
        library={library}
        commands={rideCommandsFrom(memoryRideFileStore())}
        onChange={() => undefined}
        onBack={() => undefined}
        onRunSetup={() => undefined}
        onDataChanged={() => undefined}
      />,
    );
    expect(markup).toContain("<h3>Data</h3>");
    expect(markup).toContain("Import FIT files");
    for (const gone of [
      "Backup and restore",
      "Back up",
      'aria-label="Backup file"',
      "Saves your Profile, Workouts and Ride Files to one file.",
      "Replaces all existing data with a backup file.",
    ])
      expect(markup).not.toContain(gone);
  });

  it("2020-S2 the music texts no longer mention a backup", () => {
    const text = settings.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(text).toContain(
      "you to your other devices. It is never included in a Ride File or export.",
    );
    expect(text).toContain("devices. Never in a Ride File or export.");
    expect(text.match(/backup/gi)).toEqual(["backup"]);
    expect(text).toContain("Host backups age out on their own schedule.");
  });
});

describe("2077 What's new in Settings", () => {
  it("2077-S1 Settings has a closed What's new section after What is stored about you", () => {
    expect(settings).toContain(
      `<summary class="section__title"><h3>What&#x27;s new</h3></summary>`,
    );
    expect(settings).toContain(
      "Every change to the app, including ones you have already seen.",
    );
    expect(settings).toContain(
      `<button type="button" class="btn">Show what&#x27;s new</button>`,
    );
    expect(settings.indexOf("<h3>What&#x27;s new</h3>")).toBeGreaterThan(
      settings.indexOf("<h3>What is stored about you</h3>"),
    );
    expect(settings).not.toContain('role="dialog"');
  });
});
