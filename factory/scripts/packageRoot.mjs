import { relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("../", import.meta.url)));

export function packageRoot() {
  return ROOT;
}
export function factoryFile(...parts) {
  return resolve(ROOT, ...parts);
}
export function factoryRel(...parts) {
  return relative(process.cwd(), factoryFile(...parts))
    .split(sep)
    .join("/");
}
export function projectFile(...parts) {
  return resolve(process.cwd(), ...parts);
}

export const FACTORY_FOLDER = "factory";

export function inFactoryFolder(...parts) {
  return [FACTORY_FOLDER, ...parts].join("/");
}
