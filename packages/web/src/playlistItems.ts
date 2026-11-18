export const ITEM_FIELDS =
  "items(item(id,name,duration_ms,artists(name))),next";

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

export function parsePlaylistItem(entry: unknown): {
  id: string;
  durationMs: number | undefined;
  title: string | undefined;
  artist: string | undefined;
} | null {
  if (!isRecord(entry) || !isRecord(entry.item)) return null;
  const { id, duration_ms: ms, name, artists } = entry.item;
  if (typeof id !== "string" || id === "") return null;
  const first = Array.isArray(artists) ? artists[0] : undefined;
  const artist = isRecord(first) ? first.name : undefined;
  return {
    id,
    durationMs: typeof ms === "number" ? ms : undefined,
    title: typeof name === "string" && name !== "" ? name : undefined,
    artist: typeof artist === "string" && artist !== "" ? artist : undefined,
  };
}
