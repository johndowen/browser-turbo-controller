import { readCiConfig } from "./config.mjs";

const ci = readCiConfig();

export const BUILD_ENV = ci.buildEnv;

const LIST = [
  ["typecheck", "typecheck", "typecheck", "Type check"],
  ["lint", "lint", "lint", "Lint"],
  ["dead-code", "dead-code", "deadCode", "Dead code"],
  ["unit", "test", "unit", "Unit tests with coverage"],
  ["build", "build", "build", "Build", BUILD_ENV],
  ["pwa", "browser-shard", "pwa", "Installable-app check"],
  ["e2e", "browser-shard", "e2e", "End-to-end suite", { E2E_REUSE_BUILD: "1" }],
  [
    "shots",
    "browser-shard",
    "shots",
    "Screenshot suite",
    { SHOTS_REUSE_BUILD: "1" },
  ],
  ["audit", "audit", "audit", "Dependency audit"],
  ["secrets", "secrets", "secrets", "Secret scan"],
];

export const CHECKS = LIST.map(([id, job, commandId, name, env]) => ({
  id,
  job,
  commandId,
  name,
  command: ci.commands[commandId],
  ...(env ? { env } : {}),
}));
