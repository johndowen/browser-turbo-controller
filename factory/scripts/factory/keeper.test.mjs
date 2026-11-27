import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { installKeeper, removeKeeper, unitPath } from "./keeper.mjs";

function setup(cron = "") {
  const home = mkdtempSync(join(tmpdir(), "keeper-"));
  const state = { cron, calls: [] };
  const run = (cmd, args, opts) => {
    state.calls.push([cmd, ...args].join(" "));
    if (cmd === "crontab" && args[0] === "-l")
      return { ok: true, stdout: state.cron };
    if (cmd === "crontab") state.cron = opts.input;
    return { ok: true, stdout: "" };
  };
  return { home, state, run };
}

describe("host keeper", () => {
  it("the installer writes a service unit that restarts the supervisor on exit and has a watchdog timer", () => {
    const { home, run } = setup();
    installKeeper({ root: "/r", home, run });
    const text = readFileSync(unitPath(home), "utf8");
    assert.match(text, /^Restart=always$/m);
    assert.match(text, /^WatchdogSec=\d+$/m);
    assert.match(text, /^Type=notify$/m);
    assert.match(text, /pnpm run supervise/);
  });

  it("installing twice leaves one unit and removing it leaves nothing behind", () => {
    const { home, run } = setup();
    installKeeper({ root: "/r", home, run });
    installKeeper({ root: "/r", home, run });
    assert.equal(readdirSync(join(unitPath(home), "..")).length, 1);
    removeKeeper({ home, run });
    assert.equal(existsSync(unitPath(home)), false);
  });

  it("the old reboot cron entry is removed when the unit is installed", () => {
    const { home, run, state } = setup(
      "0 1 * * * x\n@reboot cd /r && node factory/scripts/factory/factory.mjs launch --resume\n",
    );
    const out = installKeeper({ root: "/r", home, run });
    assert.equal(out.cronRemoved, true);
    assert.equal(state.cron, "0 1 * * * x\n");
  });
});
