#!/usr/bin/env node
import { realpathSync } from "node:fs";
import { chdir } from "node:process";
import { pathToFileURL } from "node:url";

const verbs = {
  launch: () => import("./launch.mjs").then((m) => m.launch),
  status: () => import("./status.mjs").then((m) => m.status),
  group: () => import("./group.mjs").then((m) => m.group),
  verify: () => import("./verify.mjs").then((m) => m.verify),
  ship: () => import("./ship.mjs").then((m) => m.ship),
  branch: () => import("./branch.mjs").then((m) => m.branch),
  stop: () => import("./stop.mjs").then((m) => m.stop),
  sync: () => import("./sync.mjs").then((m) => m.sync),
  doctor: () => import("./doctor.mjs").then((m) => m.doctor),
  logs: () => import("./logs.mjs").then((m) => m.logs),
  next: () => import("./next.mjs").then((m) => m.next),
};

export async function main(argv) {
  const [verb, ...rest] = argv;
  const json = rest.includes("--json");
  const args = rest.filter((a) => a !== "--json");
  const lines = [];
  const out = (line) => {
    if (json) lines.push(line);
    else console.log(line);
  };
  let result;
  if (!verb || !verbs[verb]) {
    result = {
      ok: false,
      error: `usage: factory <${Object.keys(verbs).join("|")}> [args] [--json]`,
    };
  } else {
    try {
      const { cloneDir } = await import("./lib.mjs");
      chdir(cloneDir());
      const { startupProblem } = await import("../config/startup.mjs");
      const problem = startupProblem(process.cwd());
      if (problem) throw new Error(problem);
      result = await (await verbs[verb]())({ args, out });
    } catch (error) {
      result = {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
  if (json) {
    console.log(JSON.stringify({ verb, ...result, output: lines }));
  } else if (!result.ok && result.error) {
    console.error(result.error);
  }
  return result.ok ? 0 : 1;
}

const invoked = process.argv[1] ? realpathSync(process.argv[1]) : "";
if (import.meta.url === pathToFileURL(invoked).href) {
  process.exit(await main(process.argv.slice(2)));
}
