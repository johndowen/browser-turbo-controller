export type MusicService = "spotify" | "apple-music";

export const MUSIC_SERVICE_LABELS: Readonly<Record<MusicService, string>> = {
  spotify: "Spotify",
  "apple-music": "Apple Music",
};

interface Connectable {
  readonly connected: boolean;
  disconnect(): void;
}

export function connectedMusicService(services: {
  readonly spotify?: { readonly connected: boolean } | undefined;
  readonly appleMusic?: { readonly connected: boolean } | undefined;
}): MusicService | null {
  if (services.appleMusic?.connected) return "apple-music";
  if (services.spotify?.connected) return "spotify";
  return null;
}

export async function connectOnly<R extends { readonly ok: boolean }>(
  connect: () => Promise<R>,
  others: readonly (Connectable | undefined)[],
): Promise<R> {
  const result = await connect();
  if (result.ok)
    for (const other of others) if (other?.connected) other.disconnect();
  return result;
}
