import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AuthClient } from "./auth.js";

const noRider: AuthClient = {
  user: () => null,
  notice: () => null,
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
  token: async () => null,
};

vi.mock("./auth.js", () => ({
  accountEnabled: () => true,
  loadAuth: async () => noRider,
}));

vi.mock("react", async (importOriginal) => {
  const real = await importOriginal<typeof import("react")>();
  let calls = 0;
  const useState = (initial: unknown) => {
    calls += 1;
    if (calls % 2 === 1) return ["out", () => {}];
    return [initial === null ? noRider : initial, () => {}];
  };
  return { ...real, default: { ...real, useState }, useState };
});

describe("1358 sign-in screen explanation", () => {
  it("1358-S1 says what the app does in at most two short paragraphs", async () => {
    const { SignInGate } = await import("./SignInGate.js");
    const html = renderToStaticMarkup(
      <SignInGate>
        <p>app</p>
      </SignInGate>,
    );
    const start = html.indexOf("</h1>");
    const end = html.indexOf("Sign in with Google");
    expect(start).toBeGreaterThan(-1);
    const between = html.slice(start, end);
    const paragraphs = [...between.matchAll(/<p>([^<]*)<\/p>/g)].map(
      (m) => m[1] ?? "",
    );
    expect(paragraphs.length).toBeGreaterThan(0);
    expect(paragraphs.length).toBeLessThanOrEqual(2);
    for (const p of paragraphs) expect(p.length).toBeLessThanOrEqual(80);
    const text = paragraphs.join(" ");
    expect(text).toMatch(/Workouts/);
    expect(text).toMatch(/account and this browser/);
    expect(text).toMatch(/never shared|not shared|nothing is shared/i);
  });
});
