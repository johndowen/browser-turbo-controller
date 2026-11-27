import { mkdirSync, writeFileSync } from "node:fs";
import { createClient, redact } from "./client.mjs";
import { portDir } from "./dir.mjs";

export const EXPORT_BLUEPRINTS = [
  "githubIssue",
  "githubPullRequest",
  "githubWorkflowRun",
  "deployment",
  "service",
];
export const DORA_SCORECARDS = [
  "dora_deploy_freq",
  "dora_lead_time",
  "dora_change_failure_rate",
  "dora_time_to_restore",
];
export const INTEGRATION = "github-ocean";
export const DASHBOARD = "factory_control_room";

const AUDIT = ["createdAt", "createdBy", "updatedAt", "updatedBy"];

export function stripAudit(value) {
  const out = { ...value };
  for (const key of AUDIT) delete out[key];
  return out;
}

export function integrationMapping(integration) {
  return {
    identifier: integration.identifier,
    integrationType: integration.integrationType,
    config: integration.config,
  };
}

export async function collectExport(client) {
  const files = {};
  for (const id of EXPORT_BLUEPRINTS) {
    const found = await client.call("GET", `/blueprints/${id}`);
    if (!found?.blueprint) throw new Error(`Blueprint ${id} not found in Port`);
    files[`blueprints/${id}.json`] = stripAudit(found.blueprint);
  }
  const integrations = await client.call("GET", "/integration");
  const integration = integrations?.integrations?.find(
    (i) => i.identifier === INTEGRATION,
  );
  if (!integration) throw new Error(`Integration ${INTEGRATION} not found`);
  files[`integrations/${INTEGRATION}.json`] = integrationMapping(integration);
  const page = await client.call("GET", `/pages/${DASHBOARD}`);
  if (!page?.page) throw new Error(`Page ${DASHBOARD} not found`);
  files[`pages/${DASHBOARD}.json`] = stripAudit(page.page);
  for (const id of EXPORT_BLUEPRINTS) {
    const found = await client.call("GET", `/blueprints/${id}/scorecards`);
    for (const card of found?.scorecards ?? []) {
      if (!DORA_SCORECARDS.includes(card.identifier)) continue;
      files[`scorecards/${card.identifier}.json`] = {
        blueprint: id,
        ...stripAudit(card),
      };
    }
  }
  return files;
}

export function writeExport(files, dir) {
  for (const [name, content] of Object.entries(files)) {
    const path = `${dir}/${name}`;
    mkdirSync(path.slice(0, path.lastIndexOf("/")), { recursive: true });
    writeFileSync(path, `${JSON.stringify(content, null, 2)}\n`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const files = await collectExport(createClient(process.env));
    writeExport(files, portDir());
    console.log(Object.keys(files).join("\n"));
  } catch (error) {
    console.error(redact(error.message, process.env));
    process.exit(1);
  }
}
