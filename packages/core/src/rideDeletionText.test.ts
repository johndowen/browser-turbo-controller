import { expect, it } from "vitest";
import { deleteConfirmation, remainingCopiesNote } from "./index.js";

it("the delete confirmation names the Ride and where it is removed from", () => {
  expect(deleteConfirmation("Sweet", "Mon", true)).toContain(
    "your account on the server",
  );
  expect(deleteConfirmation("Sweet", "Mon", false)).toContain(
    "the next time you sign in",
  );
});

it("the note after deleting says whether a copy stays on intervals.icu", () => {
  expect(remainingCopiesNote(true)).toContain("still there");
  expect(remainingCopiesNote(false)).toContain("everywhere this app keeps it");
});
