import { readFileSync } from "node:fs";

const COMMAND_KEYS = ["install", "check", "ci"];
const COMMAND_LISTS = ["precommit", "precommitFactory", "precommitApp"];
const LABEL_KEYS = ["agent", "human"];

function isText(v) {
  return typeof v === "string" && v.trim() !== "";
}

function listOfText(v) {
  return Array.isArray(v) && v.every(isText);
}

export function projectConfigProblem(text, file = "factory.settings.json") {
  let settings;
  try {
    settings = JSON.parse(text);
  } catch {
    return `${file} is not valid JSON.`;
  }
  const p = settings?.project;
  if (!p || typeof p !== "object")
    return `${file} has no project section (project.packageManager, project.commands, project.gates).`;
  if (!isText(p.packageManager))
    return `${file} project.packageManager must be text such as pnpm, npm or uv.`;
  if (!isText(p.image))
    return `${file} project.image must be a sandbox image name.`;
  for (const key of COMMAND_KEYS) {
    if (!isText(p.commands?.[key]))
      return `${file} project.commands.${key} must be a command.`;
  }
  for (const key of COMMAND_LISTS) {
    if (!listOfText(p.commands?.[key]))
      return `${file} project.commands.${key} must be a list of commands.`;
  }
  if (!listOfText(p.gates))
    return `${file} project.gates must be a list of gate names.`;
  for (const key of LABEL_KEYS) {
    if (!isText(p.labels?.[key]))
      return `${file} project.labels.${key} must be a label name.`;
  }
  if (!isText(p.filter))
    return `${file} project.filter must be GitHub search terms.`;
  if (!Number.isInteger(p.humanLimit) || p.humanLimit < 1)
    return `${file} project.humanLimit must be a whole number of 1 or more.`;
  if (!listOfText(p.standards))
    return `${file} project.standards must be a list of file paths.`;
  return null;
}

export function parseProjectConfig(text, file = "factory.settings.json") {
  const problem = projectConfigProblem(text, file);
  if (problem) throw new Error(problem);
  return JSON.parse(text).project;
}

export function readProjectConfig(file = "factory.settings.json") {
  return parseProjectConfig(readFileSync(file, "utf8"), file);
}

export function precommitCommands(config, scope) {
  const c = config.commands;
  return [
    ...c.precommit,
    ...(scope.factory ? c.precommitFactory : []),
    ...(scope.app ? c.precommitApp : []),
  ];
}

export function selectGates(config, available) {
  const names = new Map(available.map((g) => [g.name, g]));
  return config.gates.map((name) => {
    const gate = names.get(name);
    if (!gate)
      throw new Error(
        `factory.settings.json project.gates names "${name}", which is not a gate the factory has.`,
      );
    return gate;
  });
}
