import { describe, expect, it } from "vitest";
import { deleteConfirmation, remainingCopiesNote } from "./index.js";

describe("what the Rider is told", () => {
  it("the confirmation text says exactly which copies will be removed", () => {
    const signedIn = deleteConfirmation("Sweet", "Mon", true);
    expect(signedIn).toContain("this device");
    expect(signedIn).toContain("your account on the server");
    expect(signedIn).not.toContain("coach log");
    expect(signedIn).toContain("stays there");
    expect(deleteConfirmation("Sweet", "Mon", false)).toContain(
      "next time you sign in",
    );
  });

  it("the Rider can see that a copy remains on intervals.icu", () => {
    expect(remainingCopiesNote(true)).toContain("still there");
    expect(remainingCopiesNote(false)).not.toContain("intervals.icu");
  });
});
