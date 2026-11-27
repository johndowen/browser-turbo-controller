import { readFileSync } from "node:fs";
import { applyAll, dependencyOrder, listDir } from "./apply.mjs";
import { createClient, redact } from "./client.mjs";
import { portDir } from "./dir.mjs";
import { findDrift } from "./drift.mjs";

export function requireScratchOrg(env, liveOrg) {
  const wanted = env.PORT_SCRATCH_ORG?.trim();
  if (!wanted) {
    throw new Error(
      "Teardown refused: PORT_SCRATCH_ORG is not set. Name the scratch org it may remove objects from.",
    );
  }
  const names = [liveOrg?.id, liveOrg?.name, liveOrg?.slug].filter(Boolean);
  if (!names.includes(wanted)) {
    throw new Error(
      `Teardown refused: the connected org is not the scratch org ${wanted}.`,
    );
  }
}

export async function teardown(client, dir, env) {
  const found = await client.call("GET", "/organization");
  requireScratchOrg(env, found?.organization);
  const read = (name) => JSON.parse(readFileSync(`${dir}/${name}`, "utf8"));
  const blueprints = dependencyOrder([
    read("ticketResolution.json"),
    ...listDir(dir, "blueprints"),
  ]).reverse();
  const removed = [];
  const remove = async (path, name) => {
    await client.call("DELETE", path);
    removed.push(name);
  };
  const cards = [read("scorecard.json"), ...listDir(dir, "scorecards")];
  for (const card of cards)
    await remove(
      `/blueprints/${card.blueprint}/scorecards/${card.identifier}`,
      card.identifier,
    );
  for (const page of listDir(dir, "pages"))
    await remove(`/pages/${page.identifier}`, page.identifier);
  for (const bp of blueprints)
    await remove(`/blueprints/${bp.identifier}`, bp.identifier);
  return removed;
}

export async function rebuild(client, dir, env) {
  const removed = await teardown(client, dir, env);
  await applyAll(client, dir);
  const drift = await findDrift(client, dir);
  return { removed, drift, pass: drift.length === 0 };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const client = createClient(process.env);
    if (process.argv.includes("--rebuild")) {
      const result = await rebuild(client, portDir(), process.env);
      console.log(
        result.pass
          ? `PASS: removed ${result.removed.length} objects, applied ${portDir()}/, no drift`
          : `FAIL: drift after rebuild: ${result.drift.join(", ")}`,
      );
      process.exit(result.pass ? 0 : 1);
    }
    const removed = await teardown(client, portDir(), process.env);
    console.log(`Removed ${removed.length} objects: ${removed.join(", ")}`);
  } catch (error) {
    console.error(redact(error.message, process.env));
    process.exit(1);
  }
}
