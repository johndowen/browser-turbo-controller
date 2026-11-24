import { readFileSync } from "node:fs";
import { createClient, redact } from "./client.mjs";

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

export async function applyBlueprint(client, desired) {
  const path = `/blueprints/${desired.identifier}`;
  const found = await client.call("GET", path);
  if (!found?.blueprint) {
    await client.call("POST", "/blueprints", desired);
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
  await client.call("PUT", path, blueprint);
  return { action: "updated", changed, keptFormats };
}

export async function applyScorecard(client, desired) {
  const base = `/blueprints/${desired.blueprint}/scorecards`;
  const found = await client.call("GET", base);
  const current = found?.scorecards?.find(
    (s) => s.identifier === desired.identifier,
  );
  const { blueprint: _owner, ...body } = desired;
  if (!current) {
    await client.call("POST", base, body);
    return { action: "created" };
  }
  const { createdAt, createdBy, updatedAt, updatedBy, ...rest } = current;
  if (same(rest, { ...rest, ...body })) return { action: "unchanged" };
  await client.call("PUT", `${base}/${desired.identifier}`, body);
  return { action: "updated" };
}

export async function applyAll(client, dir) {
  const read = (name) => JSON.parse(readFileSync(`${dir}/${name}`, "utf8"));
  return {
    ticketResolution: await applyBlueprint(
      client,
      read("ticketResolution.json"),
    ),
    repositoryHealth: await applyScorecard(client, read("scorecard.json")),
  };
}

export function keptFormatNotes(result) {
  return (result.ticketResolution?.keptFormats ?? []).map(
    (k) => `kept live format ${k}; add it to port/ticketResolution.json`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await applyAll(createClient(process.env), "port");
    for (const note of keptFormatNotes(result)) console.error(note);
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(redact(error.message, process.env));
    process.exit(1);
  }
}
