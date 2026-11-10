/** Character offset of the start of a 1-based line, clamped to the text. */
export function lineStartOffset(text: string, line: number): number {
  let offset = 0;
  for (let i = 1; i < line; i++) {
    const next = text.indexOf("\n", offset);
    if (next === -1) return text.length;
    offset = next + 1;
  }
  return offset;
}

/** The power shown beside a Step's target: watts for a percent target, percent for watts; null without FTP. */
export function otherUnit(
  value: number,
  unit: "%" | "w",
  ftp: number | null,
): string | null {
  if (ftp === null) return null;
  return unit === "%"
    ? `${Math.round((value * ftp) / 100)} W`
    : `${Math.round((value / ftp) * 100)}%`;
}
