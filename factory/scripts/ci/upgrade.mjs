export function parseUpgrade(title, packageName) {
  const escaped = packageName.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  const m = new RegExp(
    `^(?:\\S+: )?[Bb]ump ${escaped} from (\\d+)\\.(\\d+)\\.(\\d+) to (\\d+)\\.(\\d+)\\.(\\d+)`,
  ).exec(title ?? "");
  if (!m) return null;
  const [from, to] = [m.slice(1, 4), m.slice(4, 7)].map((p) => p.map(Number));
  const kind =
    to[0] > from[0]
      ? "major"
      : to[0] === from[0] && to[1] > from[1]
        ? "minor"
        : "patch";
  const downgrade =
    to[0] < from[0] ||
    (to[0] === from[0] &&
      (to[1] < from[1] || (to[1] === from[1] && to[2] < from[2])));
  return {
    kind: downgrade ? "major" : kind,
    from: from.join("."),
    to: to.join("."),
  };
}

export function upgradeHold(title, packageName) {
  const upgrade = parseUpgrade(title, packageName);
  if (upgrade?.kind !== "major") return null;
  return `Major factory upgrade ${upgrade.from} to ${upgrade.to}, left open for the owner: a major version can need a project change.`;
}
