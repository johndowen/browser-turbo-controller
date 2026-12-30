import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PrivacyStatement } from "./PrivacyStatement.js";

const mod = await import("./AiTools.js").catch(() => undefined);

const tools = [
  { clientId: "cl_gpt", name: "", lastUsedAt: 5000 },
  { clientId: "cl_claude", name: "Claude", lastUsedAt: 2000 },
];

const make = () => {
  const calls: [string, string, string | null][] = [];
  const fetcher: typeof fetch = async (url, init) => {
    calls.push([
      String(url),
      init?.method ?? "GET",
      new Headers(init?.headers).get("Authorization"),
    ]);
    return Response.json(
      (init?.method ?? "GET") === "GET" ? { tools } : { ok: true },
    );
  };
  return { calls, fetcher };
};

const broken: typeof fetch = async () =>
  Response.json({ error: "The database is unavailable." }, { status: 503 });

describe("2304-S2 the AI tools list", () => {
  it("2304-S2 fetches and removes through /api/ai-tools and rejects on failure", async () => {
    const { calls, fetcher } = make();
    expect(await mod?.fetchAiTools(fetcher, "t1")).toEqual(tools);
    await mod?.removeAiTool(fetcher, "t1", "cl a/b");
    expect(calls).toEqual([
      ["/api/ai-tools", "GET", "Bearer t1"],
      ["/api/ai-tools?clientId=cl%20a%2Fb", "DELETE", "Bearer t1"],
    ]);
    await expect(mod?.fetchAiTools(broken, "t1")).rejects.toThrow();
    await expect(mod?.removeAiTool(broken, "t1", "cl_gpt")).rejects.toThrow();
  });
  it("2304-S2 the section, the privacy line and the Settings place", () => {
    const Section = mod?.AiToolsSection;
    const html = Section
      ? renderToStaticMarkup(
          <QueryClientProvider client={new QueryClient()}>
            <Section token={async () => "t1"} fetcher={make().fetcher} />
          </QueryClientProvider>,
        )
      : "";
    expect(html).toContain(
      '<summary class="section__title"><h3>AI tools</h3></summary>',
    );
    expect(html).toContain(
      '<p class="muted">AI tools that have read your btc account. A tool you approved that has not used your account yet is not shown.</p>',
    );
    expect(html).toContain(
      '<p class="muted">Remove stops a tool at btc. Its approval stays with the sign-in service, where you can remove it too.</p>',
    );
    expect(html).toContain(
      '<p role="status" class="muted">Loading AI tools…</p>',
    );
    expect(renderToStaticMarkup(<PrivacyStatement />)).toContain(
      "<li>Your finished Rides, with their Ride Files.</li><li>The names of the AI tools that read your account, and when each last did.</li>",
    );
    const src = readFileSync(
      new URL("./SettingsScreen.tsx", import.meta.url),
      "utf8",
    );
    const at = src.indexOf("<AiToolsSection token={() => who.auth.token()} />");
    expect(at).toBeGreaterThan(src.indexOf('<Section title="Connections"'));
    expect(at).toBeGreaterThan(-1);
    expect(at).toBeLessThan(src.indexOf('<Section title="Data">'));
  });
});

it("2304-S4 deleting an account also deletes the AI tool notes", () => {
  const db = readFileSync(
    new URL("../../server/api/_lib/db.ts", import.meta.url),
    "utf8",
  );
  const list = /const RIDER_TABLES = \[([^\]]*)\]/.exec(db)?.[1] ?? "";
  expect(list).toContain('"rider_ai_tools"');
});
