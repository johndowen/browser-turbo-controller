import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export interface ProjectHooks {
  sandboxEnv?: (
    read?: (key: string) => string | undefined,
  ) => Record<string, string>;
  buildEnv?: () => Record<string, string>;
}

export const noHooks: ProjectHooks = {};

export const SETTINGS_FILE = "factory.settings.json";

export function hooksPathFrom(text: string): string | undefined {
  const value = (JSON.parse(text) as { projectHooks?: unknown }).projectHooks;
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(
      `${SETTINGS_FILE}: projectHooks must be a path to a hooks module.`,
    );
  }
  return value;
}

export async function loadProjectHooks(
  settingsFile = SETTINGS_FILE,
): Promise<ProjectHooks> {
  if (!existsSync(settingsFile)) return noHooks;
  const path = hooksPathFrom(readFileSync(settingsFile, "utf8"));
  if (!path) return noHooks;
  const file = resolve(path);
  if (!existsSync(file)) {
    throw new Error(`${SETTINGS_FILE}: projectHooks file ${path} is missing.`);
  }
  const module = (await import(pathToFileURL(file).href)) as {
    hooks?: ProjectHooks;
  };
  if (!module.hooks) {
    throw new Error(`${path} must export \`hooks\`.`);
  }
  return module.hooks;
}

export const projectHooks: ProjectHooks = await loadProjectHooks();
