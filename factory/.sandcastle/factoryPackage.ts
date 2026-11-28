import { existsSync, readFileSync } from "node:fs";
import { settingsPath } from "../scripts/factory/link-settings.mjs";
import { factoryRel } from "../scripts/packageRoot.mjs";
import { settingFrom } from "./factorySetting.ts";

export const READ_TOKEN_KEY = "FACTORY_READ_TOKEN";

export interface PackageConfig {
  scope: string;
  registry: string;
}

export function packageConfigFrom(settingsText: string): PackageConfig | null {
  const found = (
    JSON.parse(settingsText) as { factoryPackage?: Partial<PackageConfig> }
  ).factoryPackage;
  return found?.scope && found.registry
    ? { scope: found.scope, registry: found.registry }
    : null;
}

export function packageName(config: PackageConfig): string {
  return `${config.scope}/software-factory`;
}

export function pinsFactoryPackage(
  packageJson: string,
  config: PackageConfig | null,
): boolean {
  if (!config) return false;
  const pkg = JSON.parse(packageJson) as Record<
    string,
    Record<string, string> | undefined
  >;
  return [pkg.dependencies, pkg.devDependencies].some(
    (deps) => deps && packageName(config) in deps,
  );
}

export function factoryPackageEnv(
  token: string | undefined,
  config: PackageConfig | null = readPackageConfig(),
): Record<string, string> {
  const value = token?.trim();
  if (!value || !config) return {};
  const host = config.registry.replace(/^https?:\/\//, "").replace(/\/$/, "");
  return {
    [READ_TOKEN_KEY]: value,
    [`npm_config_//${host}/:_authToken`]: value,
  };
}

export function readPackageConfig(
  file = "factory.settings.json",
): PackageConfig | null {
  return existsSync(file)
    ? packageConfigFrom(readFileSync(file, "utf8"))
    : null;
}

export function readTokenProblem(
  pinned: boolean,
  token: string | undefined,
  name = "the factory package",
): string | null {
  if (!pinned || token?.trim()) return null;
  return `${READ_TOKEN_KEY} is missing from .sandcastle/.env, and this project pins ${name}. Add a token with the read:packages scope (see ${factoryRel(".sandcastle/.env.example")}).`;
}

export function readTokenFromEnvFile(
  file: string = settingsPath(".sandcastle/.env"),
): string | undefined {
  return existsSync(file)
    ? settingFrom(readFileSync(file, "utf8"), READ_TOKEN_KEY)
    : undefined;
}

export function readTokenProblemForProject(
  token: string | undefined,
): string | null {
  const config = readPackageConfig();
  const packageJson = readFileSync(
    new URL("../../package.json", import.meta.url),
    "utf8",
  );
  return readTokenProblem(
    pinsFactoryPackage(packageJson, config),
    token,
    config ? packageName(config) : undefined,
  );
}
