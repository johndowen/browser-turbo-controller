import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { packageManifest } from "../factory/rehearse.mjs";
import {
  manifestProblems,
  nextVersion,
  privateMetadataProblems,
  publishDecision,
  REGISTRY,
  releasePullRequest,
} from "./publish.mjs";

const workflow = readFileSync(".github/workflows/factory-publish.yml", "utf8");
const feature = { number: 1, title: "Add a thing", labels: ["enhancement"] };
const fix = { number: 2, title: "Fix a thing", labels: ["bug"] };
const breaking = { number: 3, title: "Rename a setting", labels: ["breaking"] };
const merged = {
  event: "pull_request",
  merged: true,
  mergedBranch: "release/v1.1.0",
  ref: "refs/heads/main",
  defaultBranch: "main",
  repositoryPrivate: true,
};

describe("the release pull request", () => {
  it("bumps patch for fixes, minor for features and major for a breaking change", () => {
    assert.equal(nextVersion("1.2.3", [fix]), "1.2.4");
    assert.equal(nextVersion("1.2.3", [fix, feature]), "1.3.0");
    assert.equal(nextVersion("1.2.3", [fix, feature, breaking]), "2.0.0");
    assert.equal(releasePullRequest("1.2.3", [breaking]).bump, "major");
  });

  it("lists the merged tickets and says whether the release is safe to take", () => {
    const safe = releasePullRequest("1.0.0", [feature, fix]).body;
    assert.match(safe, /#1 Add a thing/);
    assert.match(safe, /#2 Fix a thing/);
    assert.match(safe, /Safe to take/);
    const unsafe = releasePullRequest("1.0.0", [fix, breaking]).body;
    assert.match(unsafe, /Needs a project change/);
    assert.match(unsafe, /#3 Rename a setting \(breaking\)/);
  });

  it("refuses an empty release", () => {
    assert.throws(() => releasePullRequest("1.0.0", []), /no merged tickets/);
  });

  it("carries nothing about the product's users or secrets", () => {
    assert.deepEqual(
      privateMetadataProblems(releasePullRequest("1.0.0", [feature])),
      [],
    );
    const leaky = {
      title: "Release",
      body: `- #4 ${["Ri", "der"].join("")} data and a token`,
    };
    assert.equal(privateMetadataProblems(leaky).length, 2);
  });
});

describe("publishing", () => {
  it("runs only after a release pull request merges, from the default branch, in a private repository", () => {
    assert.equal(publishDecision(merged).publish, true);
    assert.equal(publishDecision(merged).tag, true);
    assert.equal(
      publishDecision({ ...merged, ref: "refs/heads/other" }).publish,
      false,
    );
    assert.equal(
      publishDecision({ ...merged, repositoryPrivate: false }).publish,
      false,
    );
  });

  it("is skipped, with no tag, on every other change and on a dry run", () => {
    for (const change of [
      { merged: false },
      { event: "push" },
      { mergedBranch: "feature/x" },
      { dryRun: true },
    ]) {
      const d = publishDecision({ ...merged, ...change });
      assert.deepEqual([d.publish, d.tag], [false, false]);
    }
  });

  it("the workflow publishes only for a merged release branch, with the built-in token and no stored secret", () => {
    assert.match(workflow, /github\.event\.pull_request\.merged == true/);
    assert.match(
      workflow,
      /startsWith\(github\.event\.pull_request\.head\.ref, 'release\/'\)/,
    );
    assert.match(workflow, /packages: write/);
    assert.match(workflow, /secrets\.GITHUB_TOKEN/);
    const secrets = [...workflow.matchAll(/secrets\.(\w+)/g)].map((m) => m[1]);
    assert.deepEqual([...new Set(secrets)], ["GITHUB_TOKEN"]);
    assert.doesNotMatch(workflow, /npmjs\.org|NPM_TOKEN/);
  });

  it("the workflow refuses other branches and public repositories, and a dry run publishes nothing", () => {
    assert.match(workflow, /REPOSITORY_PRIVATE" = "true"/);
    assert.match(workflow, /GITHUB_REF" = "refs\/heads\/\$DEFAULT_BRANCH"/);
    const publish = workflow.split("- name: Publish")[1];
    assert.match(publish, /if: env\.DRY_RUN != 'true'/);
    const tag = workflow.split("- name: Tag")[1];
    assert.match(tag, /if: env\.DRY_RUN != 'true'/);
    assert.match(workflow, /npm pack --dry-run/);
  });
});

describe("the package manifest for GitHub Packages", () => {
  const settings = {
    factoryPackage: { scope: "@ownername", registry: REGISTRY },
  };
  const manifest = packageManifest({ tests: [], files: [], settings });

  it("names the GitHub Packages registry, a restricted package and the owner's lowercase scope", () => {
    assert.deepEqual(manifestProblems(manifest, "ownername"), []);
  });

  it("refuses another registry, public access or another scope", () => {
    const other = {
      ...manifest,
      publishConfig: {
        registry: "https://registry.npmjs.org",
        access: "public",
      },
    };
    assert.equal(manifestProblems(other, "ownername").length, 2);
    assert.equal(manifestProblems(manifest, "someone").length, 1);
    assert.equal(manifestProblems(manifest, "OwnerName").length, 2);
  });
});
