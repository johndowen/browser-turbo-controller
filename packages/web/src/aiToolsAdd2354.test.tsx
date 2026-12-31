import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SYNCED_SETTINGS } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ACCOUNT_SETTINGS } from "./accountSettings.js";
import { PrivacyStatement } from "./PrivacyStatement.js";
import type { AccountRider } from "./RiderForm.js";

const mod = await import("./AiTools.js").catch(() => undefined);

const fetcher: typeof fetch = async () => Response.json({ tools: [] });

const render = (props: Record<string, unknown>) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      {mod ? (
        <mod.AiToolsSection
          token={async () => "t1"}
          fetcher={fetcher}
          {...props}
        />
      ) : null}
    </QueryClientProvider>,
  );

describe("2354-S1 the key is an account setting", () => {
  it("2354-S1 synced and account lists hold aiToolsAdd", () => {
    expect(SYNCED_SETTINGS.some((s) => s === "aiToolsAdd")).toBe(true);
    expect(ACCOUNT_SETTINGS.some((s) => s === "aiToolsAdd")).toBe(true);
  });
});

describe("2354-S2 allowed and save", () => {
  it("2354-S2 reads and saves", async () => {
    expect(mod?.aiToolsAddAllowed?.({ aiToolsAdd: true })).toBe(true);
    expect(mod?.aiToolsAddAllowed?.({})).toBe(false);
    expect(mod?.aiToolsAddAllowed?.({ aiToolsAdd: "true" })).toBe(false);
    expect(mod?.aiToolsAddAllowed?.(undefined)).toBe(false);
    expect(mod?.aiToolsAddSave?.(undefined)).toBeUndefined();
    expect(
      mod?.aiToolsAddSave?.({ values: {}, saveNote: null }),
    ).toBeUndefined();
    expect(typeof mod?.aiToolsAddSave).toBe("function");
    const calls: unknown[] = [];
    const account: AccountRider = {
      values: {},
      saveNote: null,
      onSaveAsync: async (k: string, v: unknown) => {
        calls.push([k, v]);
      },
    };
    await mod?.aiToolsAddSave?.(account)?.(true);
    await mod?.aiToolsAddSave?.(account)?.(false);
    expect(calls).toEqual([
      ["aiToolsAdd", true],
      ["aiToolsAdd", false],
    ]);
  });
});

describe("2354-S3 the switch", () => {
  const onAddAllowed = async () => {};
  it("2354-S3 off, on and absent", () => {
    const off = render({ addAllowed: false, onAddAllowed });
    expect(off.match(/<input/g)?.length).toBe(1);
    expect(off).toContain('type="checkbox"');
    expect(off).toContain('role="switch"');
    expect(off).toContain('aria-checked="false"');
    expect(off).not.toMatch(/\schecked=/);
    expect(off).toMatch(
      /<label[^>]*>\s*<input[^>]*>\s*Let AI tools add Workouts and plans\s*<\/label>/,
    );
    expect(off).toContain(
      '<p class="muted">They fill empty days and can remove only what they added. Anything you edit or move becomes yours.</p>',
    );
    const on = render({ addAllowed: true, onAddAllowed });
    expect(on).toContain('aria-checked="true"');
    expect(on).toContain('checked=""');
    expect(render({ addAllowed: true })).not.toContain('role="switch"');
  });
});

describe("2354-S4 the privacy statement", () => {
  it("2354-S4 names what AI tools add", () => {
    expect(renderToStaticMarkup(<PrivacyStatement />)).toContain(
      "<li>The names of the AI tools that read your account, and when each last did.</li><li>With “Let AI tools add Workouts and plans” on in Settings, the Workouts and planned days your AI tools add, which tool added each, and that tool’s name at the time.</li>",
    );
  });
});
