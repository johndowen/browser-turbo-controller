import { readFileSync } from "node:fs";
import { rehearse } from "../factory/rehearse.mjs";
import { securityOwnerProblem } from "../factory/settings.mjs";
import { factoryFile, factoryRel } from "../packageRoot.mjs";
import { boundaryProblems } from "./boundaryRules.mjs";
import { CALLER_FILES, callPathProblems } from "./callPaths.mjs";
import { commentProblems } from "./comments.mjs";
import { factoryManifestProblems } from "./factoryManifest.mjs";
import { factoryPathProblems } from "./factoryPaths.mjs";
import {
  adrFolderProblems,
  adrMentionProblems,
  readyAssigneeProblems,
} from "./factoryRules.mjs";
import {
  boundaryFiles,
  footprintProblems,
  repoFootprint,
} from "./footprint.mjs";
import { gateTextProblems } from "./gateRules.mjs";
import { guardrailProblems, knownChecks } from "./guardrails.mjs";
import { ownerNotifyProblems } from "./notifyRules.mjs";
import { outcomeTextProblems } from "./outcomeRules.mjs";
import { ownerLoginProblems } from "./ownerLogin.mjs";
import {
  FACTORY_LEDGER,
  ownerRuleProblems,
  PROJECT_LEDGER,
} from "./ownerRules.mjs";
import { pushProblems } from "./pushRules.mjs";
import { referenceProblems } from "./references.mjs";
import { changedSince, rehearsalProblems } from "./rehearsalCheck.mjs";
import {
  missingCheckProblems,
  requiredChecksOf,
  withCalledWorkflows,
} from "./requiredChecks.mjs";
import { secretRuleProblems } from "./secretRules.mjs";

export const factoryChecks = [
  {
    name: "no-adr-folder",
    run: (ctx) => adrFolderProblems(ctx.list(".")),
  },
  {
    name: "security-owner",
    run: (ctx) => {
      const problem = ctx.exists("factory.settings.json")
        ? securityOwnerProblem(ctx.read("factory.settings.json"))
        : "factory.settings.json is missing. It names the security owner.";
      return problem ? [problem] : [];
    },
  },
  {
    name: "comments",
    run: (ctx) =>
      ctx
        .list(".")
        .filter((path) => path && path !== "pnpm-lock.yaml")
        .flatMap((path) => commentProblems(path, ctx.read(path))),
  },
  {
    name: "ready-assignee",
    run: (ctx) =>
      ctx
        .list(".")
        .filter(
          (f) =>
            /^(?:\.sandcastle|scripts|\.github)\//.test(f) &&
            /\.(?:md|mjs|ts|ya?ml)$/.test(f) &&
            !/\.test\.(?:mjs|ts)$/.test(f) &&
            f !== factoryRel("scripts/checks/factoryRules.mjs"),
        )
        .flatMap((path) => readyAssigneeProblems(path, ctx.read(path))),
  },
  {
    name: "factory-push",
    run: (ctx) =>
      ctx
        .list(".")
        .filter(
          (f) =>
            /^(?:(?:factory\/)?\.sandcastle\/[^/]+\.ts|(?:factory\/)?scripts\/factory\/[^/]+\.(?:sh|mjs)|\.github\/workflows\/.*\.ya?ml)$/.test(
              f,
            ) && !/\.test\.(?:mjs|ts)$/.test(f),
        )
        .flatMap((path) => pushProblems(path, ctx.read(path))),
  },
  {
    name: "owner-notify",
    run: (ctx) =>
      ctx
        .list(".")
        .filter((f) =>
          /^(?:(?:factory\/)?\.sandcastle\/(?:supervise|main|usageLimit)\.ts|factory\/scripts\/factory\/ship\.mjs)$/.test(
            f,
          ),
        )
        .flatMap((path) => ownerNotifyProblems(path, ctx.read(path))),
  },
  {
    name: "outcome-facts",
    run: (ctx) =>
      [
        factoryRel(".sandcastle/supervisor.ts"),
        factoryRel(".sandcastle/usageLimit.ts"),
        ".sandcastle/main.ts",
      ]
        .filter((path) => ctx.exists(path))
        .flatMap((path) => outcomeTextProblems(path, ctx.read(path))),
  },
  {
    name: "gate-facts",
    run: (ctx) =>
      ctx.exists(factoryRel(".sandcastle/gates.ts"))
        ? gateTextProblems(
            factoryRel(".sandcastle/gates.ts"),
            ctx.read(factoryRel(".sandcastle/gates.ts")),
          )
        : [],
  },
  {
    name: "adr-mentions",
    run: (ctx) =>
      ctx
        .list(".")
        .filter(
          (f) =>
            ((/^(?:\.sandcastle|factory|scripts|\.github|docs)\//.test(f) ||
              /^[\w.-]+\.md$/.test(f)) &&
              /\.(?:md|mjs|ts|sh|json|ya?ml|example)$/.test(f) &&
              !/\.test\.(?:mjs|ts)$/.test(f) &&
              !f.startsWith("scripts/checks/") &&
              !f.startsWith(factoryRel("scripts/checks/"))) ||
            f === FACTORY_LEDGER ||
            f === PROJECT_LEDGER,
        )
        .flatMap((path) => adrMentionProblems(path, ctx.read(path))),
  },
  {
    name: "doc-references",
    run: (ctx) => {
      const docFolders = ctx.config.docFolders ?? [];
      const docFiles = [
        "CLAUDE.md",
        "README.md",
        "GLOSSARY.md",
        ...ctx
          .list(".")
          .filter(
            (f) =>
              /\.md$/.test(f) &&
              (docFolders.some((d) => f.startsWith(`${d}/`)) ||
                f.startsWith(".sandcastle/") ||
                f.startsWith("factory/") ||
                f.startsWith(".github/") ||
                /^(?:e2e|(?:factory\/)?scripts\/[\w-]+)\/README\.md$/.test(f)),
          ),
      ].filter((path) => ctx.exists(path));
      const scripts = Object.keys(
        JSON.parse(ctx.read("package.json")).scripts ?? {},
      );
      return [...new Set(docFiles)].flatMap((path) =>
        referenceProblems(path, ctx.read(path), {
          exists: ctx.exists,
          scripts,
        }),
      );
    },
  },
  {
    name: "guardrail-ledger",
    run: (ctx) => {
      const projectLedger = ctx.exists(PROJECT_LEDGER)
        ? ctx.read(PROJECT_LEDGER)
        : "[]";
      const merged = JSON.stringify([
        ...JSON.parse(ctx.read(FACTORY_LEDGER)),
        ...JSON.parse(projectLedger),
      ]);
      return [
        ...guardrailProblems(merged, [
          ...knownChecks,
          ...ctx.projectCheckNames,
        ]),
        ...ownerRuleProblems({
          factoryRules: ctx.read(factoryRel("OWNER_RULES.md")),
          projectInstructions: ctx.read("CLAUDE.md"),
          factoryLedger: ctx.read(FACTORY_LEDGER),
          projectLedger,
          factoryCheckNames: factoryChecks.map((c) => c.name),
          projectCheckNames: ctx.projectCheckNames,
          knownChecks: [...knownChecks, ...ctx.projectCheckNames],
        }),
      ];
    },
  },
  {
    name: "secret-rules",
    run: (ctx) =>
      secretRuleProblems(
        ctx.read("README.md"),
        ctx.read(".gitleaks.toml"),
        ctx.read(FACTORY_LEDGER),
      ),
  },
  {
    name: "factory-boundary",
    run: (ctx) => {
      if (!ctx.exists("scripts/factory/manifest.json")) return [];
      const manifest = JSON.parse(
        ctx.read("scripts/factory/manifest.json"),
      ).files;
      const appPackages = ctx
        .list(".")
        .filter((f) => /^packages\/[^/]+\/package\.json$/.test(f))
        .map((f) => JSON.parse(ctx.read(f)).name)
        .filter(Boolean);
      return boundaryProblems(
        Object.fromEntries(
          Object.entries(manifest).filter(([path]) => ctx.exists(path)),
        ),
        ctx.read,
        appPackages,
      );
    },
  },
  {
    name: "factory-footprint",
    run: (ctx) => {
      if (!ctx.exists("scripts/factory/manifest.json")) return [];
      const manifest = JSON.parse(
        ctx.read("scripts/factory/manifest.json"),
      ).files;
      const settings = ctx.exists("factory.settings.json")
        ? JSON.parse(ctx.read("factory.settings.json"))
        : {};
      return footprintProblems(
        boundaryFiles(manifest, ctx.exists, ctx.read),
        repoFootprint({ manifest, settings, read: ctx.read }),
      );
    },
  },
  {
    name: "factory-call-paths",
    run: (ctx) =>
      CALLER_FILES.filter(ctx.exists).flatMap((file) =>
        callPathProblems(file, ctx.read(file), ctx.exists),
      ),
  },
  {
    name: "factory-required-checks",
    run: (ctx) => {
      const dir = ".github/workflows";
      if (!ctx.exists(dir)) return [];
      const required = requiredChecksOf(ctx.read("factory.settings.json"));
      if (!required)
        return ["factory.settings.json has no requiredChecks list"];
      const workflows = Object.fromEntries(
        ctx.list(dir).map((f) => [f.split("/").pop(), ctx.read(f)]),
      );
      const readPackageCopy = (name) => {
        try {
          return readFileSync(factoryFile(".github/workflows", name), "utf8");
        } catch {
          return null;
        }
      };
      return missingCheckProblems(
        required,
        withCalledWorkflows(workflows, readPackageCopy),
      );
    },
  },
  {
    name: "factory-no-owner-login",
    run: (ctx) => {
      const manifestPath = "scripts/factory/manifest.json";
      if (!ctx.exists(manifestPath) || !ctx.exists("factory.settings.json"))
        return [];
      const owner = JSON.parse(ctx.read("factory.settings.json")).securityOwner;
      const manifest = JSON.parse(ctx.read(manifestPath));
      const files = Object.entries(manifest.files)
        .filter(([path, e]) => e.class === "factory" && ctx.exists(path))
        .map(([path]) => [path, ctx.read(path)]);
      return ownerLoginProblems(owner, files);
    },
  },
  {
    name: "factory-no-literal-paths",
    run: (ctx) =>
      factoryPathProblems(
        ctx
          .list(".")
          .filter((f) => f.startsWith(`${factoryRel()}/`))
          .map((f) => [f, ctx.read(f)]),
      ),
  },
  {
    name: "factory-manifest",
    run: (ctx) =>
      ctx.exists("factory") &&
      ctx.exists("scripts/factory/manifest.json") &&
      ctx.exists("scripts/factory/README.md")
        ? factoryManifestProblems()
        : [],
  },
  {
    name: "factory-rehearsal",
    run: (ctx) =>
      !ctx.exists("scripts/factory/manifest.json")
        ? []
        : rehearsalProblems({
            env: process.env,
            manifest: JSON.parse(ctx.read("scripts/factory/manifest.json")),
            changed: changedSince,
            rehearse: () => rehearse(),
          }),
  },
];
