import { cloneDir, tsxRun } from "../../../scripts/factory/lib.mjs";

export async function group({ args, out }) {
  const result = tsxRun(cloneDir(), "factory/.sandcastle/group.ts", args);
  if (result.stdout) out(result.stdout);
  return result.ok
    ? { ok: true, data: { args } }
    : { ok: false, error: result.stderr || "group failed" };
}
