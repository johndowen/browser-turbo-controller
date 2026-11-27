import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { describe, it } from "node:test";

describe("supervision after a reboot", () => {
  it("supervision resumes by itself after a reboot through an @reboot entry running launch resume", () => {
    const out = execFileSync(
      "node",
      [
        "factory/scripts/factory/factory.mjs",
        "launch",
        "--install-supervision",
        "--print",
      ],
      {
        encoding: "utf8",
        env: { ...process.env, FACTORY_CLONE: process.cwd() },
      },
    );
    assert.match(out, /^@reboot /);
    assert.match(
      out,
      /factory\/scripts\/factory\/factory\.mjs launch --resume/,
    );
  });
});
