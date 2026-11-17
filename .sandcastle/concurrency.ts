import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { cpus, tmpdir } from "node:os";
import { join } from "node:path";

export const DEFAULT_MAX_SANDBOXES = 4;

export const LOAD_FILE = join(tmpdir(), "factory-sandbox-load.json");

export type Load = { limit: number; running: number; waiting: number };

export function resolveLimit(
  configured: string | undefined,
  cpuCount: number,
): number {
  const asked = Number(configured);
  const wanted =
    configured !== undefined && Number.isInteger(asked) && asked > 0
      ? asked
      : DEFAULT_MAX_SANDBOXES;
  return Math.max(1, Math.min(wanted, cpuCount - 1));
}

export function dockerCpuCount(): number {
  try {
    const out = execFileSync("docker", ["info", "--format", "{{.NCPU}}"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    const count = Number(out.trim());
    if (Number.isInteger(count) && count > 0) return count;
  } catch {}
  return cpus().length;
}

export async function runLimited<T, R>(
  items: T[],
  limit: number,
  work: (item: T) => Promise<R>,
  onLoad: (load: Load) => void = () => {},
): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  const queue = items.entries();
  let started = 0;
  let running = 0;
  const report = () =>
    onLoad({ limit, running, waiting: items.length - started });
  const worker = async () => {
    for (const [index, item] of queue) {
      started++;
      running++;
      report();
      try {
        results[index] = { status: "fulfilled", value: await work(item) };
      } catch (reason) {
        results[index] = { status: "rejected", reason };
      }
      running--;
      report();
    }
  };
  report();
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
  return results;
}

export function saveLoad(load: Load): void {
  try {
    writeFileSync(LOAD_FILE, JSON.stringify(load));
  } catch {}
}

function isLoad(value: unknown): value is Load {
  if (typeof value !== "object" || value === null) return false;
  return (
    "limit" in value &&
    typeof value.limit === "number" &&
    "running" in value &&
    typeof value.running === "number" &&
    "waiting" in value &&
    typeof value.waiting === "number"
  );
}

const NONE_RUNNING = "sandboxes: none running";

export function describeLoad(text: string | undefined): string {
  if (!text) return NONE_RUNNING;
  try {
    const load: unknown = JSON.parse(text);
    if (!isLoad(load)) return NONE_RUNNING;
    return `sandboxes: ${load.running} running, ${load.waiting} waiting (limit ${load.limit})`;
  } catch {
    return NONE_RUNNING;
  }
}

if (
  process.argv[1]?.endsWith("concurrency.ts") &&
  process.argv[2] === "--status"
) {
  let text: string | undefined;
  try {
    text = readFileSync(LOAD_FILE, "utf8");
  } catch {}
  console.log(describeLoad(text));
}
