import { join } from "node:path";
import {
  configProjects,
  platformProblems,
} from "@johndowen/software-factory/checks/platforms";
import {
  unsafeFindings,
  unsafeProblems,
} from "@johndowen/software-factory/checks/unsafe";
import {
  coreEntryPoints,
  coreHeadlessProblems,
  coreImportProblems,
  devicePortProblems,
} from "./coreBoundaries.mjs";
import { dataLayerProblems } from "./dataLayer.mjs";
import { deployInstallProblems } from "./deployInstall.mjs";
import { deployOnlyProductionProblems } from "./deployOnlyProduction.mjs";
import { devToolsInDependenciesProblems } from "./devToolsInDependencies.mjs";
import {
  effectServerBaselineText,
  effectServerFindings,
  effectServerProblems,
} from "./effectServerRule.mjs";
import {
  avoidTerms,
  glossaryProblems,
  newProblems,
  spacingProblems,
  spacingTokens,
} from "./glossaryChecks.mjs";
import {
  keptWrapperProblems,
  literalTestPathProblems,
} from "./keptWrappers.mjs";
import { pollingProblems } from "./pollingRule.mjs";
import {
  reloadBaselineText,
  reloadFindings,
  reloadProblems,
} from "./reloadRule.mjs";
import { riderSettingsProblems } from "./riderSettingsRule.mjs";
import { saveRetryProblems } from "./saveRetryRule.mjs";
import { storageDocProblems } from "./storageRules.mjs";
import { ellipsisProblems, motionProblems } from "./uiRules.mjs";
import {
  riderFiles,
  riderSourceHash,
  whatsNewProblems,
} from "./whatsNewRule.mjs";

const webSrc = "packages/web/src";
const BASELINE = "scripts/checks/glossary-baseline.txt";
const UNSAFE_BASELINE = "scripts/checks/unsafe-baseline.txt";
const RELOAD_BASELINE = "scripts/checks/reload-baseline.txt";
const EFFECT_BASELINE = "scripts/checks/effect-server-baseline.txt";
const LEDGER = "scripts/checks/guardrails.json";

export function glossaryFound(ctx) {
  const terms = avoidTerms(ctx.read("GLOSSARY.md"));
  return ctx
    .list(webSrc)
    .filter((f) => f.endsWith(".tsx") && !f.includes(".test."))
    .flatMap((path) => glossaryProblems(path, ctx.read(path), terms));
}

export function unsafeFound(ctx) {
  return [...ctx.list("packages"), ...ctx.list("e2e")]
    .filter((f) => /\.(?:ts|tsx)$/.test(f))
    .flatMap((path) => unsafeFindings(path, ctx.read(path)));
}

const effectFiles = (ctx) =>
  ctx
    .list("packages")
    .filter((f) => /\/src\/.*\.tsx$/.test(f) && !/\.(test|spec)\.tsx$/.test(f))
    .map((f) => [f, ctx.read(f)]);

export const projectChecks = [
  {
    name: "no-kept-wrappers",
    run: (ctx) => [
      ...keptWrapperProblems(ctx.list("scripts/checks")),
      ...literalTestPathProblems(ctx.read("package.json")),
    ],
  },
  {
    name: "glossary-terms",
    run: (ctx) =>
      newProblems(glossaryFound(ctx), ctx.read(BASELINE)).map((p) => p.message),
  },
  {
    name: "spacing-tokens",
    run: (ctx) => {
      const sizes = spacingTokens(ctx.read(join(webSrc, "tokens.css")));
      return ctx
        .list(webSrc)
        .filter((f) => f.endsWith(".css") && !f.endsWith("/tokens.css"))
        .flatMap((path) => spacingProblems(path, ctx.read(path), sizes));
    },
  },
  {
    name: "ellipsis",
    run: (ctx) =>
      ellipsisProblems(
        ctx
          .list(webSrc)
          .filter((f) => /\.tsx$/.test(f) && !f.includes(".test."))
          .map((f) => [f, ctx.read(f)]),
      ),
  },
  {
    name: "reduced-motion",
    run: (ctx) =>
      motionProblems(
        ctx
          .list(webSrc)
          .filter((f) => f.endsWith(".css"))
          .map((f) => [f, ctx.read(f)]),
      ),
  },
  {
    name: "core-boundaries",
    run: (ctx) => {
      const entryPoints = coreEntryPoints(
        ctx.read("packages/core/package.json"),
      );
      const problems = [];
      const sources = ctx
        .list("packages")
        .filter((f) => /\.(?:ts|tsx)$/.test(f));
      for (const path of sources) {
        const source = ctx.read(path);
        const isTest = /\.test\.tsx?$/.test(path);
        if (path.startsWith("packages/core/src/") && !isTest) {
          problems.push(...coreHeadlessProblems(path, source));
        }
        if (path.startsWith("packages/web/")) {
          if (path.startsWith("packages/web/src/")) {
            problems.push(...coreImportProblems(path, source, entryPoints));
          }
          problems.push(...devicePortProblems(path, source));
        }
      }
      return problems;
    },
  },
  {
    name: "unsafe-typing",
    run: (ctx) =>
      unsafeProblems(
        unsafeFound(ctx),
        ctx.read(UNSAFE_BASELINE),
        UNSAFE_BASELINE,
      ),
  },
  {
    name: "storage-inventory",
    run: (ctx) =>
      storageDocProblems(
        ctx.read("docs/storage.md"),
        ctx
          .list("packages")
          .filter((f) => /\/src\/.*\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
          .map((f) => [f, ctx.read(f)]),
      ),
  },
  {
    name: "data-layer",
    run: (ctx) =>
      dataLayerProblems(
        ctx
          .list("packages")
          .filter((f) => /\/src\/.*\.tsx?$/.test(f))
          .map((f) => [f, ctx.read(f)]),
      ),
  },
  {
    name: "rider-settings",
    run: (ctx) =>
      riderSettingsProblems(
        ctx
          .list("packages")
          .filter((f) => /\/src\/.*\.tsx?$/.test(f))
          .map((f) => [f, ctx.read(f)]),
      ),
  },
  {
    name: "deploy-install",
    run: (ctx) =>
      deployInstallProblems(
        ctx
          .list(".github/workflows")
          .filter((f) => /\.ya?ml$/.test(f))
          .map((f) => [f, ctx.read(f)]),
      ),
  },
  {
    name: "deploy-only-production",
    run: (ctx) =>
      deployOnlyProductionProblems(
        ctx
          .list(".github/workflows")
          .filter((f) => /\.ya?ml$/.test(f))
          .map((f) => [f, ctx.read(f)]),
      ),
  },
  {
    name: "dev-tools-in-dependencies",
    run: (ctx) =>
      devToolsInDependenciesProblems(
        [
          "package.json",
          ...ctx
            .list("packages")
            .filter((f) => /^packages\/[^/]+\/package\.json$/.test(f)),
        ].map((f) => [f, ctx.read(f)]),
      ),
  },
  {
    name: "polling-rule",
    run: (ctx) =>
      pollingProblems(
        ctx
          .list("packages")
          .filter(
            (f) =>
              /\/src\/.*\.tsx?$/.test(f) && !/\.(test|spec)\.tsx?$/.test(f),
          )
          .map((f) => [f, ctx.read(f)]),
      ),
  },
  {
    name: "save-retry-rule",
    run: (ctx) =>
      saveRetryProblems(
        ["packages/web/src", "packages/core/src"]
          .flatMap((d) => ctx.list(d))
          .filter((f) => /\.tsx?$/.test(f) && !/\.(test|spec)\.tsx?$/.test(f))
          .map((f) => [f, ctx.read(f)]),
      ),
  },
  {
    name: "page-reload",
    run: (ctx) =>
      reloadProblems(
        ctx
          .list("e2e")
          .filter((f) => /\.ts$/.test(f))
          .map((f) => [f, ctx.read(f)]),
        ctx.read(RELOAD_BASELINE),
      ),
  },
  {
    name: "effect-server-calls",
    run: (ctx) =>
      effectServerProblems(effectFiles(ctx), ctx.read(EFFECT_BASELINE)),
  },
  {
    name: "platforms",
    run: (ctx) =>
      platformProblems(
        ctx.read(LEDGER),
        configProjects(ctx.read("playwright.config.ts")),
      ),
  },
  {
    name: "whats-new",
    run: (ctx) =>
      whatsNewProblems(
        ctx.read("packages/web/src/whatsNew.ts"),
        riderSourceHash(riderFiles(ctx)),
      ),
  },
];

export const ledgerCheckNames = [
  ...projectChecks.map((c) => c.name).filter((n) => n !== "core-boundaries"),
  "core-headless",
  "core-imports",
  "device-ports",
];

export const writers = {
  "--write-effect-server-baseline": (ctx) =>
    effectServerBaselineText(
      effectFiles(ctx).flatMap(([f, s]) => effectServerFindings(f, s)),
    ),
  "--write-reload-baseline": (ctx) =>
    reloadBaselineText(
      ctx
        .list("e2e")
        .filter((f) => /\.ts$/.test(f))
        .flatMap((f) => reloadFindings(f, ctx.read(f))),
    ),
  "--write-baseline": (ctx) =>
    glossaryFound(ctx)
      .map((p) => p.key)
      .join("\n"),
  "--write-unsafe-baseline": (ctx) =>
    unsafeFound(ctx)
      .map((f) => f.key)
      .join("\n"),
};
