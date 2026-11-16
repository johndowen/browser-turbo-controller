import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AuthClient } from "./auth.js";
import { Identity, settingsArrival, type WhoState } from "./SettingsScreen.js";
import type { SyncStatus } from "./syncStatus.js";

const auth = (email: string | null): AuthClient => ({
  user: () => (email ? { id: "u1", name: null, email } : null),
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
  token: async () => null,
});
const ready = (email: string | null): WhoState => ({
  state: "ready",
  auth: auth(email),
});
const status = (change: Partial<SyncStatus>): SyncStatus => ({
  phase: "never",
  lastSyncedAt: null,
  error: null,
  ...change,
});

describe("Settings identity", () => {
  it("returning Rider sees their email on Settings", () => {
    const html = renderToStaticMarkup(<Identity who={ready("a@b.co")} />);
    expect(html).toContain("a@b.co");
  });
  it("new Rider signed out sees an invitation to sign in in the same place", () => {
    const html = renderToStaticMarkup(
      <Identity who={ready(null)} onOpenAccount={() => {}} />,
    );
    expect(html).toContain("Sign in to keep your settings");
    expect(html).toContain("Sign in</button>");
  });
});

describe("Settings email privacy", () => {
  it("never writes the Rider's email to the console or any log", () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map(
      (m) => vi.spyOn(console, m).mockImplementation(() => {}),
    );
    renderToStaticMarkup(<Identity who={ready("secret@b.co")} />);
    for (const s of spies) {
      expect(JSON.stringify(s.mock.calls)).not.toContain("secret@b.co");
      s.mockRestore();
    }
  });
});

describe("Settings arrival", () => {
  it("is loading until the account's settings arrive, then loaded", () => {
    const who = ready("a@b.co");
    expect(settingsArrival(who, status({}))).toBe("loading");
    expect(settingsArrival(who, status({ phase: "syncing" }))).toBe("loading");
    expect(
      settingsArrival(who, status({ phase: "synced", lastSyncedAt: 1 })),
    ).toBe("loaded");
  });
  it("shows a failed sync and never hides a signed-out Rider's settings", () => {
    expect(settingsArrival(ready("a@b.co"), status({ phase: "failed" }))).toBe(
      "failed",
    );
    expect(settingsArrival(ready(null), status({ phase: "syncing" }))).toBe(
      "loaded",
    );
  });
});
