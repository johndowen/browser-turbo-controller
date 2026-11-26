import {
  cloneDir,
  IMAGE,
  loopPids,
  sandboxKind,
  sh,
} from "../../../scripts/factory/lib.mjs";

function killGroup(pid, signal) {
  try {
    process.kill(-pid, signal);
  } catch {
    try {
      process.kill(pid, signal);
    } catch {}
  }
}

function sandboxContainers(root) {
  const listed = sh("docker", ["ps", "-q", "--filter", `ancestor=${IMAGE}`]);
  if (!listed.ok) return [];
  return listed.stdout
    .split("\n")
    .filter(Boolean)
    .filter((id) => {
      const mounts = sh("docker", [
        "inspect",
        "--format",
        "{{range .Mounts}}{{.Source}} {{end}}",
        id,
      ]).stdout;
      return mounts
        .split(" ")
        .some((m) => m === root || m.startsWith(`${root}/`));
    });
}

export async function stop({ out }) {
  const root = cloneDir();
  const pids = loopPids(root);
  for (const pid of pids) killGroup(pid, "SIGTERM");
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline && loopPids(root).length > 0) {
    await new Promise((r) => setTimeout(r, 100));
  }
  for (const pid of loopPids(root)) killGroup(pid, "SIGKILL");
  const containers =
    sandboxKind(root) === "docker" ? sandboxContainers(root) : [];
  for (const id of containers) sh("docker", ["rm", "-f", id]);
  out(
    pids.length === 0
      ? "no loop was running in this checkout."
      : `stopped ${pids.length} loop process(es).`,
  );
  out(
    `removed ${containers.length} sandbox container(s). Ticket branches and the feature branch are untouched.`,
  );
  return {
    ok: true,
    data: { stopped: pids.length, containersRemoved: containers.length },
  };
}
