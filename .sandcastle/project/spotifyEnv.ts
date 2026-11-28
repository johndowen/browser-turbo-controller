import { factorySetting } from "../../node_modules/@johndowen/software-factory/factory/.sandcastle/factorySetting.ts";

export const SPOTIFY_KEYS = [
  "SPOTIFY_LOOKUP_CLIENT_ID",
  "SPOTIFY_LOOKUP_CLIENT_SECRET",
] as const;

export function spotifyEnv(
  read: (key: string) => string | undefined = factorySetting,
): Record<string, string> {
  const values = SPOTIFY_KEYS.map((key) => read(key)?.trim());
  if (values.some((v) => !v)) return {};
  return Object.fromEntries(SPOTIFY_KEYS.map((key, i) => [key, values[i]]));
}
