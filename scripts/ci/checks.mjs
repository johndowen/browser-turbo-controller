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
    treeOnly: true,
  },
  {
    id: "lint",
    job: "biome",
    name: "Lint",
    command: "pnpm lint",
    treeOnly: true,
  },
  {
    id: "unit",
    job: "test",
    name: "Unit tests with coverage",
    command: "pnpm test:coverage",
    treeOnly: true,
  },
  {
    id: "build",
    job: "build",
    name: "Build",
    command: "pnpm build",
    env: BUILD_ENV,
    treeOnly: true,
  },
  {
    id: "pwa",
    job: "browser-shard",
    name: "Installable-app check",
    command: "pnpm verify:pwa",
    treeOnly: true,
  },
  {
    id: "e2e",
    job: "browser-shard",
    name: "End-to-end suite",
    command: "pnpm test:e2e",
    env: { E2E_REUSE_BUILD: "1" },
    treeOnly: true,
  },
  {
    id: "shots",
    job: "browser-shard",
    name: "Screenshot suite",
    command: "pnpm shots",
    env: { SHOTS_REUSE_BUILD: "1" },
    treeOnly: true,
  },
  {
    id: "audit",
    job: "audit",
    name: "Dependency audit",
    command: "pnpm audit --audit-level high",
    treeOnly: false,
  },
  {
    id: "secrets",
    job: "secrets",
    name: "Secret scan",
    command: "node scripts/ci/secret-scan.mjs",
    treeOnly: false,
  },
];
