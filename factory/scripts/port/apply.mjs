import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createClient, redact } from "./client.mjs";
import { portDir } from "./dir.mjs";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function mergeBlueprint(existing, desired) {
  const properties = { ...existing.schema.properties };
  const changed = [];
  const keptFormats = [];
  for (const [name, wanted] of Object.entries(desired.schema.properties)) {
    const live = properties[name];
    const keepsLiveFormat = Boolean(live?.format) && !wanted.format;
    const def = keepsLiveFormat ? { ...wanted, format: live.format } : wanted;
    if (keepsLiveFormat) keptFormats.push(`${name}:${live.format}`);
    if (!same(live, def)) {
      properties[name] = def;
      changed.push(name);
    }
  }
  const relations = { ...(existing.relations ?? {}) };
  for (const [name, def] of Object.entries(desired.relations ?? {})) {
    if (!same(relations[name], def)) {
      relations[name] = def;
      changed.push(`relation:${name}`);
    }
  }
  if (existing.title !== desired.title) changed.push("title");
  if (!changed.length) return { changed, keptFormats, blueprint: null };
  const { createdAt, createdBy, updatedAt, updatedBy, ...settable } = existing;
  return {
    changed,
    keptFormats,
    blueprint: {
      ...settable,
      title: desired.title,
      schema: { ...existing.schema, properties },
      relations,
    },
  };
}

export async function applyBlueprint(client, desired, dryRun = false) {
  const path = `/blueprints/${desired.identifier}`;
  const found = await client.call("GET", path);
  if (!found?.blueprint) {
    if (!dryRun) await client.call("POST", "/blueprints", desired);
    return {
      action: "created",
      changed: Object.keys(desired.schema.properties),
    };
  }
  const { changed, keptFormats, blueprint } = mergeBlueprint(
    found.blueprint,
    desired,
  );
  if (!blueprint) return { action: "unchanged", changed, keptFormats };
  if (!dryRun) await client.call("PUT", path, blueprint);
  return { action: "updated", changed, keptFormats };
}

export async function applyScorecard(client, desired, dryRun = false) {
  const base = `/blueprints/${desired.blueprint}/scorecards`;
  const found = await client.call("GET", base);
  const current = found?.scorecards?.find(
    (s) => s.identifier === desired.identifier,
  );
  const { blueprint: _owner, ...body } = desired;
  if (!current) {
    if (!dryRun) await client.call("POST", base, body);
    return { action: "created" };
  }
  const { createdAt, createdBy, updatedAt, updatedBy, ...rest } = current;
  if (same(rest, { ...rest, ...body })) return { action: "unchanged" };
  if (!dryRun) await client.call("PUT", `${base}/${desired.identifier}`, body);
  return { action: "updated" };
}

const AUDIT = ["createdAt", "createdBy", "updatedAt", "updatedBy"];
const settable = (value) =>
  Object.fromEntries(Object.entries(value).filter(([k]) => !AUDIT.includes(k)));
const covers = (live, desired) =>
  same(settable(live), { ...settable(live), ...desired });

export const listDir = (dir, sub) => {
  const path = `${dir}/${sub}`;
  if (!existsSync(path)) return [];
  return readdirSync(path)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(`${path}/${f}`, "utf8")));
};

export function dependencyOrder(blueprints) {
  const byId = new Map(blueprints.map((b) => [b.identifier, b]));
  const done = new Set();
  const out = [];
  const visit = (b) => {
    if (done.has(b.identifier)) return;
    done.add(b.identifier);
    for (const rel of Object.values(b.relations ?? {})) {
      const target = byId.get(rel.target);
      if (target) visit(target);
    }
    out.push(b);
  };
  for (const b of blueprints) visit(b);
  return out;
}

async function applyObject(client, desired, { path, base, list, key }, dryRun) {
  const found = await client.call("GET", list ?? path);
  const live = list
    ? found?.[key]?.find((o) => o.identifier === desired.identifier)
    : found?.[key];
  if (!live) {
    if (!dryRun) await client.call("POST", base, desired);
    return { action: "created" };
  }
  if (covers(live, desired)) return { action: "unchanged" };
  if (!dryRun) await client.call("PUT", path, desired);
  return { action: "updated" };
}

async function applyIntegration(client, desired, dryRun) {
  const found = await client.call("GET", "/integration");
  const live = found?.integrations?.find(
    (i) => i.identifier === desired.identifier,
  );
  if (!live) throw new Error(`Integration ${desired.identifier} not found`);
  if (same(live.config, desired.config)) return { action: "unchanged" };
  if (!dryRun)
    await client.call("PATCH", `/integration/${desired.identifier}`, {
      config: desired.config,
    });
  return { action: "updated" };
}

export async function applyAll(client, dir, { dryRun = false } = {}) {
  const read = (name) => JSON.parse(readFileSync(`${dir}/${name}`, "utf8"));
  const result = { dryRun };
  const blueprints = dependencyOrder([
    read("ticketResolution.json"),
    ...listDir(dir, "blueprints"),
  ]);
  for (const bp of blueprints) {
    result[bp.identifier] =
      bp.identifier === "ticketResolution"
        ? await applyBlueprint(client, bp, dryRun)
        : await applyObject(
            client,
            bp,
            {
              path: `/blueprints/${bp.identifier}`,
              base: "/blueprints",
              key: "blueprint",
            },
            dryRun,
          );
  }
  for (const integration of listDir(dir, "integrations")) {
    result[integration.identifier] = await applyIntegration(
      client,
      integration,
      dryRun,
    );
  }
  for (const page of listDir(dir, "pages")) {
    result[page.identifier] = await applyObject(
      client,
      page,
      { path: `/pages/${page.identifier}`, base: "/pages", key: "page" },
      dryRun,
    );
  }
  result.repositoryHealth = await applyScorecard(
    client,
    read("scorecard.json"),
    dryRun,
  );
  for (const card of listDir(dir, "scorecards")) {
    result[card.identifier] = await applyScorecard(client, card, dryRun);
  }
  return result;
}

export const changesIn = (result) =>
  Object.entries(result)
    .filter(([, v]) => v?.action && v.action !== "unchanged")
    .map(([name, v]) => `${name} (${v.action})`);

export function keptFormatNotes(result) {
  return (result.ticketResolution?.keptFormats ?? []).map(
    (k) =>
      `kept live format ${k}; add it to ${portDir()}/ticketResolution.json`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const dryRun = process.argv.includes("--dry-run");
    const result = await applyAll(createClient(process.env), portDir(), {
      dryRun,
    });
    for (const note of keptFormatNotes(result)) console.error(note);
    if (dryRun)
      console.error(
        `dry run, nothing changed. Would change: ${changesIn(result).join(", ") || "nothing"}`,
      );
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(redact(error.message, process.env));
    process.exit(1);
  }
}
