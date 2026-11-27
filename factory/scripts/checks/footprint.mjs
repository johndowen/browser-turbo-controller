import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const escapeText = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

export function appFootprint({ tracked, manifest, packageJsons, settings }) {
  const factoryFolders = new Set();
  for (const [path, entry] of Object.entries(manifest)) {
    if (entry.class === "factory" && path.includes("/")) {
      factoryFolders.add(path.split("/")[0]);
    }
  }
  const shared = new Set(
    tracked
      .filter((p) => p.startsWith("factory/"))
      .map((p) => p.split("/")[1])
      .filter(Boolean),
  );
  const folders = [
    ...new Set(
      tracked
        .filter((p) => p.includes("/"))
        .map((p) => p.split("/")[0])
        .filter(
          (f) => !f.startsWith(".") && !factoryFolders.has(f) && !shared.has(f),
        ),
    ),
  ];
  const packages = packageJsons
    .map((text) => JSON.parse(text).name)
    .filter(Boolean);
  const vendors = settings.vendors ?? [];
  return { folders, packages, vendors };
}

export function footprintPattern({ folders, packages, vendors }) {
  const parts = [
    ...folders.map((f) => `(?<![\\w.@/-])${escapeText(f)}/`),
    ...packages.map((p) => `(?<![\\w@./-])${escapeText(p)}(?![\\w-])`),
    ...vendors.map(escapeText),
  ];
  return parts.length ? new RegExp(parts.join("|"), "i") : null;
}

export function footprintProblems(files, footprint) {
  const pattern = footprintPattern(footprint);
  if (!pattern) return [];
  return files.flatMap(([path, source]) => {
    const hit = pattern.exec(source);
    return hit
      ? [
          `${path}: a file under the factory boundary mentions "${hit[0]}", which belongs to the project it is used in (a top-level folder, workspace package or vendor); take it from the project config.`,
        ]
      : [];
  });
}

export function repoFootprint({
  tracked = execFileSync("git", ["ls-files"], { encoding: "utf8" })
    .split("\n")
    .filter(Boolean),
  read = (p) => readFileSync(p, "utf8"),
  manifest,
  settings,
}) {
  const packageJsons = tracked
    .filter((p) => /(?:^|\/)package\.json$/.test(p))
    .filter((p) => p !== "package.json" && !p.startsWith("factory/"))
    .map(read);
  const root = tracked.includes("package.json") ? [read("package.json")] : [];
  return appFootprint({
    tracked,
    manifest,
    packageJsons: [...packageJsons, ...root],
    settings,
  });
}

export function boundaryFiles(
  manifest,
  exists = existsSync,
  read = (p) => readFileSync(p, "utf8"),
) {
  return Object.entries(manifest)
    .filter(([path, e]) => e.class === "factory" && exists(path))
    .map(([path]) => [path, read(path)]);
}
