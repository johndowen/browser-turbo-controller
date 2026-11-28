function classify(from, to) {
  if (to[0] !== from[0]) return to[0] > from[0] ? "major" : "downgrade";
  if (to[1] !== from[1]) return to[1] > from[1] ? "minor" : "downgrade";
  return to[2] >= from[2] ? "patch" : "downgrade";
}

export function parseUpgrade(title, packageName) {
  const escaped = packageName.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  const m = new RegExp(
    `^(?:\\S+: )?[Bb]ump ${escaped} from (\\d+)\\.(\\d+)\\.(\\d+) to (\\d+)\\.(\\d+)\\.(\\d+)`,
  ).exec(title ?? "");
  if (!m) return null;
  const [from, to] = [m.slice(1, 4), m.slice(4, 7)].map((p) => p.map(Number));
  const kind = classify(from, to);
  return {
    kind: kind === "downgrade" ? "major" : kind,
    from: from.join("."),
    to: to.join("."),
  };
}

export function upgradeHold(title, packageName) {
  const upgrade = parseUpgrade(title, packageName);
  if (upgrade?.kind !== "major") return null;
  return `Major factory upgrade ${upgrade.from} to ${upgrade.to}, left open for the owner: a major version can need a project change.`;
}
