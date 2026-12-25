import type { SettingValues } from "@turbo/core";
import { GENRES, type Genre } from "@turbo/core";
import {
  type CoachSettings,
  coachSettingsFrom,
  saveCoach,
} from "./coachSettings.js";
import { saveGenre } from "./spotifyLink.js";

export type RideChoice =
  | { readonly key: "coach"; readonly value: CoachSettings }
  | { readonly key: "genre"; readonly value: Genre | "off" };

export function keepAccountChoices(account: SettingValues): void {
  if (account.coach !== undefined) saveCoach(coachSettingsFrom(account.coach));
  const genre = account.genre;
  const found = GENRES.find((g) => g === genre);
  if (found) saveGenre(found);
  else if (genre === "off") saveGenre("off");
}

export function saveRideChoice(
  choice: RideChoice,
  send: (change: RideChoice) => void,
): void {
  if (choice.key === "coach") saveCoach(choice.value);
  else saveGenre(choice.value);
  send(choice);
}
