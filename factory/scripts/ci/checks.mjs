export const BUILD_ENV = {
  VITE_SPOTIFY_CLIENT_ID: "e2e-client",
  VITE_CLERK_PUBLISHABLE_KEY: "pk_test_e2e",
};

export const CHECKS = [
  {
    id: "typecheck",
    job: "typecheck",
    name: "Type check",
    command: "pnpm typecheck",
  },
  {
    id: "lint",
    job: "lint",
    name: "Lint",
    command: "pnpm lint",
  },
  {
    id: "dead-code",
    job: "dead-code",
    name: "Dead code",
    command: "pnpm dead-code",
  },
  {
    id: "unit",
    job: "test",
    name: "Unit tests with coverage",
    command: "pnpm test:coverage",
  },
  {
    id: "build",
    job: "build",
    name: "Build",
    command: "pnpm build",
    env: BUILD_ENV,
  },
  {
    id: "pwa",
    job: "browser-shard",
    name: "Installable-app check",
    command: "pnpm verify:pwa",
  },
  {
    id: "e2e",
    job: "browser-shard",
    name: "End-to-end suite",
    command: "pnpm test:e2e",
    env: { E2E_REUSE_BUILD: "1" },
  },
  {
    id: "shots",
    job: "browser-shard",
    name: "Screenshot suite",
    command: "pnpm shots",
    env: { SHOTS_REUSE_BUILD: "1" },
  },
  {
    id: "audit",
    job: "audit",
    name: "Dependency audit",
    command: "node factory/scripts/ci/audit.mjs",
  },
  {
    id: "secrets",
    job: "secrets",
    name: "Secret scan",
    command: "node factory/scripts/ci/secret-scan.mjs",
  },
];
