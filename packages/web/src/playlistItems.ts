export const ITEM_FIELDS = "items(item(id,duration_ms)),next";

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

export function parsePlaylistItem(
  entry: unknown,
): { id: string; durationMs: number | undefined } | null {
  if (!isRecord(entry) || !isRecord(entry.item)) return null;
  const { id, duration_ms: ms } = entry.item;
  if (typeof id !== "string" || id === "") return null;
  return { id, durationMs: typeof ms === "number" ? ms : undefined };
}
