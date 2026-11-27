import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { factoryFile } from "../packageRoot.mjs";
import { cloneDir, git, imageName, sandboxKind, sh } from "./lib.mjs";
import { exportCheckout, steps } from "./verify-export.mjs";

function stream(command, args, options) {
  const r = spawnSync(command, args, { stdio: "inherit", ...options });
  return r.status === 0;
}

export async function verify({ args, out }) {
  const root = cloneDir();
  const ref = args[0] ?? "HEAD";
  const kind = sandboxKind(root);
  const dir = mkdtempSync(
    join(kind === "docker" ? homedir() : tmpdir(), "verify-"),
  );
  const cleanup = [dir];
  try {
    const exported = exportCheckout(root, ref, dir);
    if (!exported.ok) return { ok: false, error: exported.error };
    out("secret scan over the full history");
    let path = process.env.PATH;
    const needsImageBinary =
      kind === "docker" &&
      !sh("gitleaks", ["version"]).ok &&
      !sh("test", ["-x", join(root, "gitleaks")]).ok;
    if (needsImageBinary) {
      const tools = mkdtempSync(join(tmpdir(), "verify-tools-"));
      cleanup.push(tools);
      const cat = spawnSync(
        "docker",
        [
          "run",
          "--rm",
          "--entrypoint",
          "cat",
          imageName(),
          "/usr/local/bin/gitleaks",
        ],
        { maxBuffer: 1 << 28 },
      );
      if (cat.status === 0) {
        writeFileSync(join(tools, "gitleaks"), cat.stdout);
        chmodSync(join(tools, "gitleaks"), 0o755);
        path = `${tools}:${path}`;
      }
    }
    if (
      !stream("node", [factoryFile("scripts/ci/secret-scan.mjs")], {
        cwd: root,
        env: { ...process.env, PATH: path },
      })
    ) {
      return { ok: false, error: "the secret scan failed" };
    }
    const short = git(root, "rev-parse", "--short", ref).stdout;
    if (kind === "docker") {
      out(`verifying ${short} in a container`);
      const ok = stream("docker", [
        "run",
        "--rm",
        "-v",
        `${dir}:/home/agent/workspace`,
        "-w",
        "/home/agent/workspace",
        "-e",
        "LOGS=/tmp",
        "--entrypoint",
        "bash",
        imageName(),
        "-c",
        steps,
      ]);
      return ok
        ? { ok: true, data: { ref } }
        : { ok: false, error: `verify failed for ${short}` };
    }
    out(`verifying ${short} on this machine, in a clean export`);
    const logs = mkdtempSync(join(tmpdir(), "verify-logs-"));
    cleanup.push(logs);
    const port = sh("node", [
      "-e",
      'const s=require("net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})',
    ]).stdout;
    const ok = stream("bash", ["-c", steps], {
      cwd: dir,
      env: { ...process.env, LOGS: logs, E2E_PORT: port },
    });
    return ok
      ? { ok: true, data: { ref } }
      : { ok: false, error: `verify failed for ${short}` };
  } finally {
    for (const d of cleanup) rmSync(d, { recursive: true, force: true });
  }
}
