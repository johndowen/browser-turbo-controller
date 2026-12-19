import { readFileSync } from "node:fs";
import { Library, memoryLibraryStore, memoryRideFileStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SettingsScreen } from "./SettingsScreen.js";

describe("1480 backup Rides come from the account only", () => {
  it("1480-S1 takes the account's Rides and names what it could not read", async () => {
    const { accountBackupRides } = await import(
      "./accountBackupRides.js"
    ).catch(() => ({ accountBackupRides: undefined }));
    expect(accountBackupRides).toBeTypeOf("function");
    const got = await accountBackupRides?.({
      index: {
        ids: ["u", "o"],
        missing: [
          { id: "m", name: "Morning ride" },
          { id: "p", name: "Hill ride", preparing: true },
        ],
      },
      read: async (id: string) => (id === "u" ? ["account-u"] : null),
    });
    expect(got?.rideIds).toEqual(["u"]);
    expect(await got?.readRide("u")).toEqual(["account-u"]);
    expect(got?.unnamed).toEqual(["Morning ride", "o"]);
    expect(got?.preparing).toEqual(["Hill ride"]);
  });

  it("1480-S2 backUp reads no device Ride File", () => {
    const src = readFileSync(
      new URL("./SettingsScreen.tsx", import.meta.url),
      "utf8",
    );
    const cut = src.slice(
      src.indexOf("const backUp = async"),
      src.indexOf("const restore = async"),
    );
    expect(cut).toContain("accountBackupRides(");
    expect(cut).not.toContain("rideFiles");
  });

  it("1480-S3 Back up is disabled with no signed-in Rider", async () => {
    const library = await Library.open(memoryLibraryStore(), () => "id");
    const html = renderToStaticMarkup(
      <SettingsScreen
        library={library}
        rideFiles={memoryRideFileStore()}
        onChange={() => undefined}
        onBack={() => undefined}
        onRunSetup={() => undefined}
        onDataChanged={() => undefined}
      />,
    );
    const button = html.match(/<button[^>]*>\s*Back up\s*<\/button>/)?.[0];
    expect(button).toContain('disabled=""');
  });
});
