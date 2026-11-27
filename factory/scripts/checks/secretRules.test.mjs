import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertNeutralFile } from "./neutralTest.mjs";
import { readmeSecretSettings, secretRuleProblems } from "./secretRules.mjs";

const readme =
  "Set `VITE_AUTH_PUBLISHABLE_KEY`, `AUTH_SECRET_KEY`, `TOKEN_KEYS`, `DATABASE_URL`, `HOST_ORG_ID`.";
const rule = (name) =>
  `[[rules]]\nid = "x"\nregex = '''${name}["']?\\s*=\\s*\\w+'''\n`;
const ledger = JSON.stringify([
  { check: "secret-rules", incident: "Accounts release missed TOKEN_KEYS" },
]);

describe("readmeSecretSettings", () => {
  it("finds secret settings and skips public ones", () => {
    assert.deepEqual(readmeSecretSettings(readme), [
      "AUTH_SECRET_KEY",
      "DATABASE_URL",
      "TOKEN_KEYS",
    ]);
  });
});

describe("secretRuleProblems", () => {
  it("fails a README secret setting with no scan rule", () => {
    const toml = rule("AUTH_SECRET_KEY") + rule("DATABASE_URL");
    const found = secretRuleProblems(readme, toml, "[]");
    assert.equal(found.length, 1);
    assert.match(found[0], /TOKEN_KEYS/);
  });
  it("passes when every secret setting has a rule", () => {
    const toml = ["AUTH_SECRET_KEY", "DATABASE_URL", "TOKEN_KEYS"]
      .map(rule)
      .join("");
    assert.deepEqual(secretRuleProblems(readme, toml, ledger), []);
  });
  it("fails a ledger entry that does not name the Accounts release", () => {
    const bad = JSON.stringify([{ check: "secret-rules", incident: "x" }]);
    assert.equal(secretRuleProblems("", "", bad).length, 1);
  });
});

describe("factory knowledge of the app", () => {
  it("this test file names nothing that belongs to the project it runs in", () => {
    assertNeutralFile(import.meta.url);
  });
});
