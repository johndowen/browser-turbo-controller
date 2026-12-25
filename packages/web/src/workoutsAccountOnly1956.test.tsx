import { Library, memoryLibraryStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { PlanningCalendar } from "./PlanningCalendar.js";
import { WorkoutsScreen } from "./WorkoutsScreen.js";

const noop = () => undefined;
const open = async () => {
  const library = await Library.open(memoryLibraryStore(), () => "d1");
  await library.setFtp(200);
  await library.create("Device Tempo", "-10m 80%");
  return library;
};
const account = [{ id: "a1", name: "Account Climb", text: "-10m 90%" }];

it("1956-S1 the list and the picker show the account's Workouts, not the device's", async () => {
  const library = await open();
  const list = renderToStaticMarkup(
    <WorkoutsScreen
      library={library}
      ftp={200}
      onChange={noop}
      onRide={noop}
      onOpenSettings={noop}
      initialSource="mine"
      initialQuery=""
      accountWorkouts={account}
    />,
  );
  expect(list).toContain("Account Climb");
  expect(list).not.toContain("Device Tempo");
  const picker = renderToStaticMarkup(
    <PlanningCalendar
      library={library}
      onChange={noop}
      today="2030-01-06"
      initialPickDate="2030-01-10"
      accountWorkouts={account}
    />,
  );
  expect(picker).toContain("Account Climb");
  expect(picker).not.toContain("Device Tempo");
});

it("1956-S2 a device-only Workout's detail says it is no longer available", async () => {
  const library = await open();
  const html = renderToStaticMarkup(
    <WorkoutsScreen
      library={library}
      ftp={200}
      onChange={noop}
      onRide={noop}
      onOpenSettings={noop}
      initialView={{ kind: "detail", source: "saved", id: "d1" }}
      accountWorkouts={[]}
    />,
  );
  expect(html).toContain("This Workout is no longer available.");
  expect(html).not.toContain("Device Tempo");
});
