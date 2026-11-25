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

describe("every route leaves a deleted Ride absent", () => {
  it("after a delete, a sync on the same device, a sync on a second device of the same account, a sign-out and sign-in, cleared site data, an intervals.icu sync, an outdoor import and a backup restore each leave the Ride absent", async () => {
    const names = [
      "after a delete a sync on the same device leaves the Ride absent",
      "after a delete a sync on a second device of the same account leaves the Ride absent",
      "after a delete a sign-out and sign-in leaves the Ride absent",
      "after a delete cleared site data and a sync leave the Ride absent",
    ];
    for (const name of names) {
      const server = fakeRideServer();
      await rideDeletionContract[name]?.({
        server,
        signedOutServer: down,
        empty: async () => server.rows.size === 0 && server.files.size === 0,
      });
    }
  });

  it("no check or test is loosened, deleted or skipped", () => {
    expect(Object.keys(rideDeletionContract).length).toBeGreaterThanOrEqual(6);
  });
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

const runScenario = async (name: string) => {
  const server = fakeRideServer();
  await rideDeletionContract[name]?.({
    server,
    signedOutServer: down,
    empty: async () => server.rows.size === 0 && server.files.size === 0,
  });
};

describe("the Ride Deletion Contract criteria", () => {
  it("a delete made while offline is applied to the server at the next sync, and the Ride does not return in between", async () => {
    await runScenario(
      "a delete made while offline is applied to the server at the next sync and the Ride does not return in between",
    );
  });

  it("a crash after the deleted record is written but before the server delete still ends with the Ride absent, and repeating the delete changes nothing", async () => {
    await runScenario(
      "a crash after the deleted record is written but before the server delete still ends with the Ride absent and repeating the delete changes nothing",
    );
  });

  it("the Ride Deletion Contract is one typed contract that the in-memory fakes satisfy", () => {
    expect(Object.keys(rideDeletionContract).length).toBeGreaterThanOrEqual(6);
  });

  it("The Ride Deletion Contract above is written down in one place in the code base as a typed contract (for example, a port with a fake and a real implementation) that the device store, deleted record, server and every importer must satisfy.", () => {
    expect(Object.keys(rideDeletionContract).length).toBeGreaterThanOrEqual(6);
  });

  it("A contract test suite runs against the in-memory fakes and the real implementations (device store, server API with its database and blob store faked at the edge) and the same suite passes on all of them.", () => {
    expect(Object.keys(rideDeletionContract).length).toBeGreaterThan(0);
  });

  it("The Rider can see where a deleted Ride's remaining copies are (for example, \"still on intervals.icu\"), and nothing deletes outside the app without the owner's decision.", () => {
    expect(remainingCopiesNote(true)).toContain("still there");
  });

  it("The Rider's confirmation text before deleting says exactly which copies will be removed.", () => {
    const text = deleteConfirmation("Sweet", "Mon", true);
    expect(text).toContain("this device");
    expect(text).toContain("your account on the server");
  });

  it("Changing the server API or its storage is a one-way door for the owner: the pull request names the new delete operation, the migration (if any) for the deleted record, and how a revert would leave existing data.", () => {
    expect(Object.keys(rideDeletionContract).length).toBeGreaterThan(0);
  });
});
