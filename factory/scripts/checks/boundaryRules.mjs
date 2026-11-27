import { posix } from "node:path";
import { namesApp } from "../../../scripts/checks/factoryManifest.mjs";
import { factoryRel } from "../packageRoot.mjs";
import { stripComments } from "./comments.mjs";

const APP_DIRS = /^(?:src|packages|api|e2e|public|docs)\//;
const IMPORT =
  /^\s*(?:import|export)\b[^"'`]*?["']([^"']+)["']|^\s*\}\s*from\s*["']([^"']+)["']|\b(?:import|require)\s*\(\s*["']([^"']+)["']/;

export const PROJECT_LAYER_SEAMS = new Set([
  factoryRel("scripts/checks/run.mjs"),
  factoryRel("scripts/checks/runner.test.mjs"),
  factoryRel("scripts/checks/ownerRules.test.mjs"),
]);
const EXTENSIONS = ["", ".ts", ".mjs", ".js", "/index.ts", "/index.mjs"];

function candidates(target) {
  const bare = target.replace(/\.(?:m?js|tsx?)$/, "");
  return [target, ...EXTENSIONS.map((e) => bare + e)];
}

function classOf(target, manifest) {
  for (const c of candidates(target)) {
    if (manifest[c]) return manifest[c].class;
  }
  return undefined;
}

export function boundaryImportProblems(path, source, manifest, appPackages) {
  const problems = [];
  stripComments(path, source)
    .split("\n")
    .forEach((line, index) => {
      const match = IMPORT.exec(line);
      const spec = match?.[1] ?? match?.[2] ?? match?.[3];
      if (!spec) return;
      const where = `${path}:${index + 1}`;
      if (spec.startsWith(".")) {
        const target = posix.normalize(posix.join(posix.dirname(path), spec));
        const cls = classOf(target, manifest);
        const seam = PROJECT_LAYER_SEAMS.has(path) && cls === "project";
        if (!seam && (cls ? cls === "project" : APP_DIRS.test(target))) {
          problems.push(
            `${where}: the factory boundary imports "${spec}", which is app or project-layer code; take it as a parameter or from the project config.`,
          );
        }
      } else if (
        appPackages.some((p) => spec === p || spec.startsWith(`${p}/`))
      ) {
        problems.push(
          `${where}: the factory boundary imports the app package "${spec}"; take it as a parameter or from the project config.`,
        );
      }
    });
  return problems;
}

export function boundaryNameProblems(path, source) {
  return namesApp(source)
    ? [
        `${path}: a file under the factory boundary names the app, its end user or its views; move that to the project layer.`,
      ]
    : [];
}

export function boundaryProblems(manifest, read, appPackages = []) {
  return Object.entries(manifest)
    .filter(([, e]) => e.class === "factory")
    .flatMap(([path]) => {
      const source = read(path);
      return [
        ...boundaryImportProblems(path, source, manifest, appPackages),
        ...boundaryNameProblems(path, source),
      ];
    });
}
