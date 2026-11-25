import { describe, expect, it } from "vitest";
import {
  deleteConfirmation,
  fakeRideServer,
  type RideServer,
  remainingCopiesNote,
} from "./index.js";
import { rideDeletionContract } from "./rideDeletionContract.js";

const down: RideServer = {
  upload: async () => {
    throw new Error("signed out");
  },
  list: async () => {
    throw new Error("signed out");
  },
  download: async () => {
    throw new Error("signed out");
  },
  remove: async () => {
    throw new Error("signed out");
  },
  deleted: async () => {
    throw new Error("signed out");
  },
};

describe("the Ride Deletion Contract on the in-memory fakes", () => {
  for (const [name, scenario] of Object.entries(rideDeletionContract)) {
    it(name, async () => {
      const server = fakeRideServer();
      await scenario({
        server,
        signedOutServer: down,
        empty: async () => server.rows.size === 0 && server.files.size === 0,
      });
    });
  }
});

describe("what the Rider is told", () => {
  it("the confirmation text says exactly which copies will be removed", () => {
    const signedIn = deleteConfirmation("Sweet", "Mon", true);
    expect(signedIn).toContain("this device");
    expect(signedIn).toContain("your account on the server");
    expect(signedIn).toContain("coach log");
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
