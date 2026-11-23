import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { cloneDir, git, IMAGE, sandboxKind, sh } from "./lib.mjs";

const steps = `
    pnpm install --frozen-lockfile >/dev/null 2>&1 || { echo "install FAILED"; exit 1; }
    pnpm check > "$LOGS/check.log" 2>&1; c=$?
    grep -E "Test Files|Tests |Found [0-9]+ warning|rror" "$LOGS/check.log" | tail -8
    echo "check exit=$c"; [ "$c" = 0 ] || exit 1
    pnpm ci:all --skip secrets > "$LOGS/ci.log" 2>&1; e=$?
    sed -n "/^CI checks:/,\\$p" "$LOGS/ci.log"; echo "ci:all exit=$e"; exit $e
  `;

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
    const archive = spawnSync("git", ["archive", ref], {
      cwd: root,
      maxBuffer: 1 << 30,
    });
    if (archive.status !== 0)
      return { ok: false, error: `git archive ${ref} failed` };
    spawnSync("tar", ["-x", "-C", dir], { input: archive.stdout });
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
          IMAGE,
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
      !stream("node", ["scripts/ci/secret-scan.mjs"], {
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
        IMAGE,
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
