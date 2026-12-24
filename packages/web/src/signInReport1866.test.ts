import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { scrubText } from "./errorReporting.js";
import { signInError, startSignIn } from "./signInReport.js";

describe("1866", () => {
  it("1866-S1 signInError names the step and the real error", () => {
    expect(
      signInError("start", new Error("Clerk: failed to load")).message,
    ).toBe("Sign-in start failed: Clerk: failed to load");
    expect(signInError("start", "x").message).toBe("Sign-in start failed: x");
    expect(
      signInError(
        "download",
        new TypeError(
          "Failed to fetch dynamically imported module: /assets/clerkAuth-abc.js",
        ),
      ).message,
    ).toBe(
      "Sign-in download failed: Failed to fetch dynamically imported module: /assets/clerkAuth-abc.js",
    );
  });

  it("1866-S2 startSignIn reports a failure once and rethrows", async () => {
    const calls: unknown[] = [];
    const boom = new Error("boom");
    await expect(
      startSignIn(
        () => Promise.reject(boom),
        (error) => calls.push(error),
      ),
    ).rejects.toBe(boom);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toBeInstanceOf(Error);
    expect(calls[0]).toHaveProperty("message", "Sign-in start failed: boom");
    const ok: unknown[] = [];
    expect(
      await startSignIn(
        () => Promise.resolve(7),
        (error) => ok.push(error),
      ),
    ).toBe(7);
    expect(ok).toHaveLength(0);
  });

  it("1866-S3 scrubText hides an email", () => {
    expect(
      scrubText("Couldn't find rider.one@example.com in this instance"),
    ).toBe("Couldn't find [redacted] in this instance");
  });

  it("1866-S4 auth and authRecovery use the report", () => {
    expect(
      readFileSync(new URL("./auth.ts", import.meta.url), "utf8"),
    ).toContain("startSignIn(() => loadClerkAuth(publishableKey()))");
    expect(
      readFileSync(new URL("./authRecovery.ts", import.meta.url), "utf8"),
    ).toContain('reportCrash(signInError("download", error))');
  });
});
