import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { factoryChecks } from "../../factory/scripts/checks/factoryLayer.mjs";
import { knownChecks } from "../../factory/scripts/checks/guardrails.mjs";
import {
  FACTORY_LEDGER,
  FACTORY_RULES,
  ownerRuleProblems,
  PROJECT_LEDGER,
  ruleBullets,
} from "../../factory/scripts/checks/ownerRules.mjs";
import { ledgerCheckNames } from "./projectLayer.mjs";

const read = (p) => readFileSync(p, "utf8");
const factoryLedger = JSON.parse(read(FACTORY_LEDGER));
const projectLedger = JSON.parse(read(PROJECT_LEDGER));
const before = JSON.parse(
  read("scripts/checks/fixtures/rules-before-split.json"),
);

const addedSinceSplit = [
  "Every story and decision in the extraction spec has a test or a recorded reason",
];

const projectCheckNames = () => ledgerCheckNames;

const inputs = () => ({
  factoryRules: read(FACTORY_RULES),
  projectInstructions: read("CLAUDE.md"),
  factoryLedger: read(FACTORY_LEDGER),
  projectLedger: read(PROJECT_LEDGER),
  factoryCheckNames: factoryChecks.map((c) => c.name),
  projectCheckNames: projectCheckNames(),
  knownChecks: [...knownChecks, ...ledgerCheckNames],
});

describe("owner rules split", () => {
  it("classes every owner rule as factory-wide or project and links each to a check or a recorded reason", () => {
    const bullets = [
      ...ruleBullets(read(FACTORY_RULES)),
      ...ruleBullets(read("CLAUDE.md")),
    ];
    assert.ok(bullets.length >= 17);
    assert.deepEqual(ownerRuleProblems(inputs()), []);
    const unlinked = ownerRuleProblems({
      ...inputs(),
      factoryRules: `${read(FACTORY_RULES)}- **A rule with no link.** Nothing.\n`,
    });
    assert.match(unlinked.join("\n"), /links to no check or ledger entry/);
  });

  it("keeps the factory-wide rules, checks and ledger entries in the factory layer and the project's own in the project layer", () => {
    const factoryChecked = new Set(factoryLedger.map((e) => e.check));
    for (const c of factoryChecks)
      assert.ok(factoryChecked.has(c.name), c.name);
    const projectChecked = new Set(projectLedger.map((e) => e.check));
    for (const name of projectCheckNames()) {
      assert.ok(projectChecked.has(name), name);
    }
    for (const c of factoryChecks)
      assert.equal(projectChecked.has(c.name), false);
    const misplaced = ownerRuleProblems({
      ...inputs(),
      projectLedger: JSON.stringify([
        ...projectLedger,
        { name: "x", kind: "mechanical", check: "comments", incident: "x" },
      ]),
    });
    assert.match(misplaced.join("\n"), /names factory check "comments"/);
    for (const e of factoryLedger.filter((x) => x.kind === "prose")) {
      assert.ok(read(FACTORY_RULES).includes(e.name), e.name);
    }
  });

  it("makes the project instructions refer to the factory's rules and hold only this project's rules", () => {
    const claude = read("CLAUDE.md");
    assert.ok(claude.includes(FACTORY_RULES));
    const own = ruleBullets(claude);
    for (const bullet of ruleBullets(read(FACTORY_RULES))) {
      assert.equal(own.includes(bullet), false, bullet.slice(0, 50));
    }
    for (const e of factoryLedger.filter((x) => x.kind === "prose")) {
      assert.equal(claude.includes(`**${e.name}`), false, e.name);
    }
    const dropped = ownerRuleProblems({
      ...inputs(),
      projectInstructions: "# none\n",
    });
    assert.match(dropped.join("\n"), /does not refer to the factory's rules/);
  });

  it("keeps the lookup-only Spotify app rule with this project", () => {
    const name =
      "Only a lookup-only Spotify app's values may be passed to factory sandboxes";
    assert.ok(projectLedger.some((e) => e.name === name));
    assert.equal(
      factoryLedger.some((e) => e.name === name),
      false,
    );
    assert.ok(read("CLAUDE.md").includes(`**${name}`));
    assert.equal(read(FACTORY_RULES).includes("Spotify"), false);
  });

  it("loses no rule: the set of rules before and after the split is the same", () => {
    const after = [...factoryLedger, ...projectLedger].map((e) => e.name);
    assert.equal(new Set(after).size, after.length);
    assert.deepEqual([...after].sort(), [...before, ...addedSinceSplit].sort());
  });
});
