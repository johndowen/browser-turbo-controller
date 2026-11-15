import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { bwrap } from "@ai-hero/sandcastle/sandboxes/bwrap";
import { docker } from "@ai-hero/sandcastle/sandboxes/docker";
import { seatbelt } from "@ai-hero/sandcastle/sandboxes/seatbelt";
import { factorySetting } from "./factorySetting.ts";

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

export interface NativeExtras {
  e2ePort: number;
  claudeTmp?: string;
}

export function sandboxFor(
  kind: SandboxKind,
  image: string,
  extras: NativeExtras = { e2ePort: 4174 },
) {
  if (kind === "docker") return docker({ imageName: image });
  const browsers = playwrightBrowsersPath(
    process.platform,
    process.env,
    homedir(),
  );
  const env: Record<string, string> = {
    PLAYWRIGHT_BROWSERS_PATH: browsers,
    E2E_PORT: String(extras.e2ePort),
  };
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
  const claudeTmp = realpathSync(
    mkdtempSync(join(tmpdir(), "sandcastle-claude-")),
  );
  claudeTmps.add(claudeTmp);
  return sandboxFor(kind, image, { e2ePort: await freePort(), claudeTmp });
}
