import type { SettingValues } from "@turbo/core";
import { GENRES } from "@turbo/core";
import { coachSettingsFrom, saveCoach } from "./coachSettings.js";
import { saveGenre } from "./spotifyLink.js";

export type RideChoice =
  | {
      readonly key: "coach";
      readonly value: ReturnType<typeof coachSettingsFrom>;
    }
  | { readonly key: "genre"; readonly value: (typeof GENRES)[number] | "off" };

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
