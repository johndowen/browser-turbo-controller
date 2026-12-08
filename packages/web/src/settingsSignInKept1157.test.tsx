import { onlineManager } from "@tanstack/react-query";
import { Library, memoryLibraryStore } from "@turbo/core";
import { afterEach, expect, it } from "vitest";
import { NEEDS_CONNECTION, rideSettings } from "./accountSettings.js";

afterEach(() => onlineManager.setOnline(true));

it("1157-S2 the account settings module keeps its offline note and Ride fallback", async () => {
  const library = await Library.open(memoryLibraryStore(), () => "id");
  await library.setFtp(200);
  expect(NEEDS_CONNECTION).toBe("Needs a connection to save");
  expect(rideSettings(library, { ftp: 287 }).ftp).toBe(287);
});
