export type ConnectionKey =
  | "spotifyTokens"
  | "appleMusicToken"
  | "spotifySources"
  | "appleMusicSources";

let listener: (key: ConnectionKey) => void = () => {};

export function onConnectionChanged(l: (key: ConnectionKey) => void): void {
  listener = l;
}
export function announceConnection(key: ConnectionKey): void {
  try {
    listener(key);
  } catch {}
}
