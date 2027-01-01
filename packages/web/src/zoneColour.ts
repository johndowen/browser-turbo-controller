const TOKEN = /^var\((--[\w-]+)\)$/;

export function resolveColour(colour: string): string {
  const name = TOKEN.exec(colour)?.[1];
  if (!name) return colour;
  if (typeof getComputedStyle !== "function") return "";
  return getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
}
