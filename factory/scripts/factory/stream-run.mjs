import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { factoryRel } from "../packageRoot.mjs";

export const TAIL_LINES = 40;

export function streamRun(
  command,
  { onLine, tailLines = TAIL_LINES, env } = {},
) {
  return new Promise((resolve) => {
    const child = spawn(command, {
      shell: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, ...env },
    });
    const tail = [];
    const take = (line) => {
      tail.push(line);
      if (tail.length > tailLines) tail.shift();
      onLine?.(line);
    };
    const readers = [child.stdout, child.stderr].map(
      (stream) =>
        new Promise((done) => {
          createInterface({ input: stream }).on("line", take).on("close", done);
        }),
    );
    child.on("close", async (status) => {
      await Promise.all(readers);
      resolve({ status: status ?? 1, tail });
    });
  });
}

export function failureSummary(command, { status, tail }) {
  return [
    `FAILED (exit ${status}): ${command}`,
    `last ${tail.length} lines:`,
    ...tail.map((l) => `  ${l}`),
  ].join("\n");
}

if (process.argv[1]?.endsWith("stream-run.mjs")) {
  const command = process.argv.slice(2).join(" ");
  if (!command) {
    console.error(
      `usage: node ${factoryRel("scripts/factory/stream-run.mjs")} <command>`,
    );
    process.exit(2);
  }
  const result = await streamRun(command, {
    onLine: (line) => console.log(line),
  });
  if (result.status !== 0) {
    console.error(failureSummary(command, result));
    process.exit(result.status);
  }
}
