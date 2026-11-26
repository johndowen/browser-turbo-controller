import { readFileSync } from "node:fs";

const read = (name) => readFileSync(`.github/workflows/${name}`, "utf8");

export const FACTORY_WORKFLOWS = [
  "factory-ci.yml",
  "factory-smoke.yml",
  "factory-pr-body.yml",
  "factory-gardener.yml",
];

export const callerText = () => read("ci.yml");

export const pipelineText = () =>
  [read("ci.yml"), read("factory-ci.yml"), read("factory-smoke.yml")].join(
    "\n",
  );

export const factoryCi = () => read("factory-ci.yml");
