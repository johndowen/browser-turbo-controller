import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { factoryChecks } from "./factoryLayer.mjs";
import { createContext, runChecks } from "./runner.mjs";

const config = existsSync("factory.settings.json")
  ? JSON.parse(readFileSync("factory.settings.json", "utf8"))
  : {};
const layer = config.projectChecks
  ? await import(pathToFileURL(config.projectChecks).href)
  : {};
const ctx = createContext(process.argv, config);
ctx.projectCheckNames = layer.ledgerCheckNames ?? [];

for (const [flag, write] of Object.entries(layer.writers ?? {})) {
  if (process.argv.includes(flag)) {
    console.log(write(ctx));
    process.exit(0);
  }
}

const { problems } = runChecks({
  factoryChecks,
  projectChecks: layer.projectChecks ?? [],
  config,
  ctx,
});
for (const p of problems) console.error(`check: ${p}`);
process.exit(problems.length > 0 ? 1 : 0);
