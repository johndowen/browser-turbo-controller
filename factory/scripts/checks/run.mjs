import { existsSync, readFileSync } from "node:fs";
import {
  glossaryFound,
  projectChecks,
  unsafeFound,
} from "../../../scripts/checks/projectLayer.mjs";
import { factoryChecks } from "./factoryLayer.mjs";
import { createContext, runChecks } from "./runner.mjs";

const ctx = createContext(process.argv);

if (process.argv.includes("--write-baseline")) {
  console.log(
    glossaryFound(ctx)
      .map((p) => p.key)
      .join("\n"),
  );
  process.exit(0);
}
if (process.argv.includes("--write-unsafe-baseline")) {
  console.log(
    unsafeFound(ctx)
      .map((f) => f.key)
      .join("\n"),
  );
  process.exit(0);
}

const config = existsSync("factory.settings.json")
  ? JSON.parse(readFileSync("factory.settings.json", "utf8"))
  : {};
const { problems } = runChecks({ factoryChecks, projectChecks, config, ctx });
for (const p of problems) console.error(`check: ${p}`);
process.exit(problems.length > 0 ? 1 : 0);
