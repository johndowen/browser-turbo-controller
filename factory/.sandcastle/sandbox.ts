import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { bwrap } from "@ai-hero/sandcastle/sandboxes/bwrap";
import { docker } from "@ai-hero/sandcastle/sandboxes/docker";
import { seatbelt } from "@ai-hero/sandcastle/sandboxes/seatbelt";
import { factorySetting } from "./factorySetting.ts";
import { type ProjectHooks, projectHooks } from "./projectHooks.ts";

export const SANDBOX_KINDS = ["seatbelt", "bwrap", "docker"] as const;
export type SandboxKind = (typeof SANDBOX_KINDS)[number];

export function sandboxKindFor(
  platform: NodeJS.Platform,
  override: string | undefined,
): { kind: SandboxKind } | { error: string } {
  const chosen = override?.trim();
  if (chosen) {
    return (SANDBOX_KINDS as readonly string[]).includes(chosen)
      ? { kind: chosen as SandboxKind }
      : {
          error: `Invalid FACTORY_SANDBOX "${chosen}". Use ${SANDBOX_KINDS.join(", ")}, or leave it unset for this OS's default (seatbelt on macOS, docker elsewhere).`,
        };
  }
  return { kind: platform === "darwin" ? "seatbelt" : "docker" };
}

export function configuredSandboxKind():
  | { kind: SandboxKind }
  | { error: string } {
  return sandboxKindFor(process.platform, factorySetting("FACTORY_SANDBOX"));
}

export function playwrightBrowsersPath(
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
  home: string,
): string {
  if (env.PLAYWRIGHT_BROWSERS_PATH) return env.PLAYWRIGHT_BROWSERS_PATH;
  return platform === "darwin"
    ? join(home, "Library", "Caches", "ms-playwright")
    : join(home, ".cache", "ms-playwright");
}

export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() =>
        typeof address === "object" && address
          ? resolve(address.port)
          : reject(new Error("No port was assigned.")),
      );
    });
  });
}

export const MAX_SOCKET_PATH = 103;
const SANDCASTLE_DIR_BYTES = "/sandcastle-seatbelt-XXXXXX/tmp".length;
const SOCKET_NAME_BYTES = "/tsx-4294967295/4294967295.pipe".length;
const SHORT_TMP_BASE = "/private/tmp";

export function socketPathLength(base: string): number {
  return Buffer.byteLength(base) + SANDCASTLE_DIR_BYTES + SOCKET_NAME_BYTES;
}

export function nativeTmpBase(
  platform: NodeJS.Platform,
  tmp: string,
  short: string = SHORT_TMP_BASE,
): { base: string } | { error: string } {
  if (platform !== "darwin" || socketPathLength(tmp) <= MAX_SOCKET_PATH)
    return { base: tmp };
  if (socketPathLength(short) <= MAX_SOCKET_PATH) return { base: short };
  return {
    error: `The temp path ${tmp} is too long for the sandbox's sockets on macOS, and ${short} cannot be used. Set TMPDIR to a short writable folder (under 40 characters), then launch again.`,
  };
}

export function nativeTmpProblem(
  kind: SandboxKind,
  tmp: string = tmpdir(),
  short?: string,
): string | null {
  if (kind === "docker") return null;
  const result = nativeTmpBase(process.platform, tmp, short);
  return "error" in result ? result.error : null;
}

export interface NativeExtras {
  e2ePort: number;
  claudeTmp?: string;
}

export function sandboxEnv(
  e2ePort: number,
  browsers: string | undefined,
  readSetting?: (key: string) => string | undefined,
  hooks: ProjectHooks = projectHooks,
): Record<string, string> {
  const env: Record<string, string> = {
    E2E_PORT: String(e2ePort),
    ...hooks.sandboxEnv?.(readSetting),
  };
  if (browsers) env.PLAYWRIGHT_BROWSERS_PATH = browsers;
  return env;
}

export function sandboxFor(
  kind: SandboxKind,
  image: string,
  extras: NativeExtras = { e2ePort: 4174 },
) {
  if (kind === "docker")
    return docker({ imageName: image, env: projectHooks.sandboxEnv?.() });
  const browsers = playwrightBrowsersPath(
    process.platform,
    process.env,
    homedir(),
  );
  const env = sandboxEnv(extras.e2ePort, browsers);
  const mounts = [
    { hostPath: browsers, sandboxPath: browsers, readonly: true },
  ];
  if (extras.claudeTmp) {
    env.CLAUDE_CODE_TMPDIR = extras.claudeTmp;
    mounts.push({
      hostPath: extras.claudeTmp,
      sandboxPath: extras.claudeTmp,
      readonly: false,
    });
  }
  return kind === "seatbelt"
    ? seatbelt({ env, mounts })
    : bwrap({ env, mounts });
}

const claudeTmps = new Set<string>();
process.once("exit", () => {
  for (const dir of claudeTmps) rmSync(dir, { recursive: true, force: true });
});

export async function newSandbox(kind: SandboxKind, image: string) {
  if (kind === "docker") return sandboxFor(kind, image);
  const tmp = nativeTmpBase(process.platform, tmpdir());
  if ("error" in tmp) throw new Error(tmp.error);
  process.env.TMPDIR = tmp.base;
  const claudeTmp = realpathSync(
    mkdtempSync(join(tmp.base, "sandcastle-claude-")),
  );
  claudeTmps.add(claudeTmp);
  return sandboxFor(kind, image, { e2ePort: await freePort(), claudeTmp });
}
