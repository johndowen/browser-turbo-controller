// Splits a sorted list into `total` shares and returns share `index` (1-based).
// Round-robin, so every item lands in exactly one share.
export function parseShard(text) {
  const match = /^(\d+)\/(\d+)$/.exec(text);
  if (!match) throw new Error(`Bad shard "${text}": expected i/n, e.g. 1/4`);
  const index = Number(match[1]);
  const total = Number(match[2]);
  if (index < 1 || index > total)
    throw new Error(`Bad shard "${text}": i must be 1 to n`);
  return { index, total };
}

export function pickShard(items, shard) {
  if (shard === undefined) return items;
  const { index, total } = parseShard(shard);
  return items.filter((_, i) => i % total === index - 1);
}
