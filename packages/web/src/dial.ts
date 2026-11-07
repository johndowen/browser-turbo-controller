/** The dial's arc is full at this share of FTP. */
export const DIAL_MAX_PERCENT = 130;

const DARK = "#0b0d12";
const LIGHT = "#ffffff";

/** How much of the ring the power arc fills (0 to 1); an unknown power fills none. */
export function arcFraction(power: number | null, ftp: number): number {
  if (power === null || ftp <= 0) return 0;
  return Math.min(1, Math.max(0, power / ftp / (DIAL_MAX_PERCENT / 100)));
}

/** The Zone-pill text colour (dark or light) that reads best on a Zone colour. */
export function onZoneColour(zoneHex: string): string {
  return contrastRatio(zoneHex, DARK) >= contrastRatio(zoneHex, LIGHT) ? DARK : LIGHT;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
