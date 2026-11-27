import { execFileSync } from "node:child_process";

export const REHEARSAL_BASE_ENV = "FACTORY_REHEARSAL_BASE";
export const REHEARSAL_RUNNING_ENV = "FACTORY_REHEARSAL_RUNNING";

export function changedSince(base, run = execFileSync) {
  if (!base || /^0+$/.test(base)) return null;
  try {
    return run("git", ["diff", "--name-only", `${base}...HEAD`], {
      encoding: "utf8",
    })
      .split("\n")
      .filter(Boolean);
  } catch {
    return null;
  }
}

export function touchesFactoryFile(changed, manifest) {
  if (changed === null) return true;
  const files = manifest.files ?? {};
  return changed.some((path) => files[path]?.class === "factory");
}

export function rehearsalProblems({ env, manifest, rehearse, changed }) {
  const base = env[REHEARSAL_BASE_ENV];
  if (base === undefined || env[REHEARSAL_RUNNING_ENV]) return [];
  if (!touchesFactoryFile(changed(base), manifest)) return [];
  const result = rehearse();
  return result.ok
    ? []
    : [`the extraction rehearsal fails: ${result.error.trim()}`];
}
