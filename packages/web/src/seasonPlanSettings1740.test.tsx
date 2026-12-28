import { existsSync, readFileSync } from "node:fs";
import { QueryClient } from "@tanstack/react-query";
import {
  isSettingKey,
  Library,
  memoryLibraryStore,
  SECRET_SETTINGS,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ACCOUNT_SETTINGS, saveSettingOptions } from "./accountSettings.js";
import { SettingsScreen } from "./SettingsScreen.js";

const mod = await import("./SeasonPlanSettings.js").catch(() => undefined);
const SeasonPlanSettings = mod?.SeasonPlanSettings;
const seasonPlanSave = mod?.seasonPlanSave;
const render = renderToStaticMarkup;
const debriefMod = await import("./DebriefSwitch.js").catch(() => undefined);

it("1740-S1 shows today's phase and a Change plan button, no form", () => {
  const plan = {
    holdFitness: 70,
    goals: [
      {
        kind: "peak" as const,
        name: "Summer peak",
        date: "2030-07-01",
        targetFitness: 90,
      },
    ],
  };
  const html = SeasonPlanSettings
    ? render(
        <SeasonPlanSettings
          plan={plan}
          today="2030-04-08"
          onSave={async () => undefined}
        />,
      )
    : "";
  expect(html).toContain(
    '<p class="season-phase">Build: 12 weeks to Summer peak</p>',
  );
  expect(html).toContain('<p class="season-hold">Fitness to keep: 70');
  expect(html).not.toContain("Change plan");
  expect(html).not.toContain("<form");
});

it("1740-S2 no plan shows the empty line, and the button only with onSave", () => {
  const a = SeasonPlanSettings
    ? render(
        <SeasonPlanSettings
          plan={null}
          today="2030-04-08"
          onSave={async () => undefined}
        />,
      )
    : "";
  const b = SeasonPlanSettings
    ? render(<SeasonPlanSettings plan={null} today="2030-04-08" />)
    : "";
  expect(a).toContain('<p class="season-phase">No season plan yet.</p>');
  expect(b).toContain('<p class="season-phase">No season plan yet.</p>');
  expect(a).toContain(
    '<button type="button" class="btn">Plan your season</button>',
  );
  expect(b).not.toContain("<button");
});

it("1740-S3 seasonPlanSave saves through onSaveAsync", async () => {
  const calls: unknown[][] = [];
  const account = {
    values: {},
    saveNote: null,
    onSaveAsync: async (...args: unknown[]) => {
      calls.push(args);
    },
  };
  const save = seasonPlanSave?.(account);
  await save?.({ holdFitness: 70, goals: [] });
  expect(calls).toEqual([["seasonPlan", { holdFitness: 70, goals: [] }]]);
  expect(seasonPlanSave?.(undefined)).toBeUndefined();
  expect(seasonPlanSave?.({ values: {}, saveNote: null })).toBeUndefined();
  expect(typeof save).toBe("function");
});

it("1740-S4 Settings has a Season plan section between Profile and Appearance", async () => {
  const library = await Library.open(memoryLibraryStore(), () => "id");
  const html = renderToStaticMarkup(
    <SettingsScreen
      library={library}
      commands={null}
      onChange={() => undefined}
      onBack={() => undefined}
      onRunSetup={() => undefined}
      onDataChanged={() => undefined}
      account={{
        values: { seasonPlan: { holdFitness: 70, goals: [] } },
        saveNote: null,
        onSaveAsync: async () => undefined,
      }}
    />,
  );
  expect(html).toMatch(
    /<details class="card section"[^>]*><summary class="section__title"><h3>Season plan<\/h3><\/summary>/,
  );
  expect(html).toContain(
    '<p class="season-phase">Hold: keeping Fitness near 70</p>',
  );
  expect(html).toContain("Clear season");
  const at = html.indexOf("<h3>Season plan</h3>");
  expect(at).toBeGreaterThan(html.indexOf("<h3>Profile</h3>"));
  expect(at).toBeLessThan(html.indexOf("<h3>Appearance</h3>"));
});

it("1742-S1 SeasonPlanSettings uses the shared Button, not a bare button", () => {
  const src = readFileSync(
    new URL("./SeasonPlanSettings.tsx", import.meta.url),
    "utf8",
  );
  expect(src).toContain('import { Button } from "./components.js";');
  expect(src).not.toContain("<button");
});

it("1742-S2 the Clear season and Plan your season buttons are shared btn buttons", () => {
  const onSave = async () => undefined;
  const a = SeasonPlanSettings
    ? render(
        <SeasonPlanSettings
          plan={{ holdFitness: 70, goals: [] }}
          today="2030-04-08"
          onSave={onSave}
        />,
      )
    : "";
  const b = SeasonPlanSettings
    ? render(
        <SeasonPlanSettings plan={null} today="2030-04-08" onSave={onSave} />,
      )
    : "";
  expect(a).toContain(
    '<button type="button" class="btn">Clear season</button>',
  );
  expect(b).toContain(
    '<button type="button" class="btn">Plan your season</button>',
  );
});

const summerPlan = {
  goals: [
    {
      kind: "peak" as const,
      name: "Summer peak",
      date: "2030-07-01",
      targetFitness: 90,
    },
  ],
};
const renderPlan = (holdFitness: number | null) =>
  SeasonPlanSettings
    ? render(
        <SeasonPlanSettings
          plan={{ goals: summerPlan.goals, holdFitness }}
          today="2030-04-08"
          onSave={async () => undefined}
        />,
      )
    : "";

it("1797-S1 the plan shows its phase, the Fitness to keep with Change, and Clear season", () => {
  const html = renderPlan(70);
  expect(html).toContain(
    '<p class="season-phase">Build: 12 weeks to Summer peak</p>',
  );
  expect(html).toContain('<p class="season-hold">Fitness to keep: 70');
  expect(html).toContain(
    '<button aria-label="Change the Fitness to keep" type="button" class="btn btn--compact">Change</button>',
  );
  expect(html).toContain(
    '<button type="button" class="btn">Clear season</button>',
  );
  expect(html).not.toContain("Change plan");
  expect(html).not.toContain("<form");
});

it("1797-S2 no Fitness to keep reads none and the old one-page form is gone", () => {
  expect(renderPlan(null)).toContain("Fitness to keep: none");
  const dir = new URL("./", import.meta.url);
  expect(
    readFileSync(new URL("SeasonPlanSettings.tsx", dir), "utf8"),
  ).not.toContain("SeasonPlanCard");
  expect(existsSync(new URL("SeasonPlanCard.tsx", dir))).toBe(false);
});

it("1833-S1 a declined offer shows the Offer them again line", () => {
  const plan = {
    holdFitness: 70,
    goals: [
      {
        kind: "peak" as const,
        name: "Summer peak",
        date: "2030-07-01",
        targetFitness: 90,
      },
    ],
  };
  const html = (declined: boolean) =>
    SeasonPlanSettings
      ? render(
          <SeasonPlanSettings
            plan={plan}
            today="2030-04-08"
            onSave={async () => undefined}
            offerDeclined={declined}
            onOfferAgain={async () => {}}
          />,
        )
      : "";
  expect(html(true)).toContain(
    '<p class="season-offer">The Calendar no longer offers the rides for Summer peak. <button type="button" class="btn btn--compact">Offer them again</button></p>',
  );
  expect(html(false)).not.toContain("season-offer");
});

it("1833-S2 peakOfferAgain saves peakOfferDeclined false", async () => {
  const calls: unknown[][] = [];
  const fn = mod?.peakOfferAgain({
    values: {},
    saveNote: null,
    onSaveAsync: async (...a: unknown[]) => {
      calls.push(a);
    },
  });
  await fn?.();
  expect(calls).toEqual([["peakOfferDeclined", false]]);
});

it("1855-S1 rideDebrief is a setting, not a secret, and an account setting", () => {
  const debriefKey: string = "rideDebrief";
  expect(isSettingKey("rideDebrief")).toBe(true);
  expect(SECRET_SETTINGS.some((k) => k === debriefKey)).toBe(false);
  expect(ACCOUNT_SETTINGS.some((k) => k === "rideDebrief")).toBe(true);
});

it("1855-S3 Privacy holds the After-Ride debrief switch for a signed-in Rider", async () => {
  const library = await Library.open(memoryLibraryStore(), () => "id");
  const html = (values: Record<string, unknown>, signedIn?: boolean) =>
    renderToStaticMarkup(
      <SettingsScreen
        library={library}
        commands={null}
        onChange={() => undefined}
        onBack={() => undefined}
        onRunSetup={() => undefined}
        onDataChanged={() => undefined}
        {...(signedIn ? { signedIn } : {})}
        account={{
          values,
          saveNote: null,
          onSaveAsync: async () => undefined,
        }}
      />,
    );
  const off = html({}, true);
  expect(off).toContain("<h3>AI debrief</h3>");
  expect(off.slice(off.indexOf("<h3>AI debrief</h3>"))).toContain(
    '<input type="checkbox" role="switch" aria-checked="false"/> After-Ride debrief',
  );
  expect(off).toContain(
    '<p class="muted">Ride numbers only: no location, name or email.</p>',
  );
  expect(html({ rideDebrief: true }, true)).toContain(
    '<input type="checkbox" role="switch" aria-checked="true" checked=""/> After-Ride debrief',
  );
  expect(html({ rideDebrief: true })).not.toContain("After-Ride debrief");
});

it("1855-S5 AccountSettings passes signedIn to SettingsScreen", () => {
  const src = readFileSync(
    new URL("./AccountSettings.tsx", import.meta.url),
    "utf8",
  );
  expect(src).toContain("signedIn={token !== null}");
});

it("1855-S4 rideDebriefSave saves through onSaveAsync", async () => {
  const save = debriefMod?.rideDebriefSave;
  const calls: unknown[] = [];
  const fn = save?.({
    values: {},
    saveNote: null,
    onSaveAsync: async (k, v) => {
      calls.push([k, v]);
    },
  });
  await fn?.(true);
  await fn?.(false);
  expect(calls).toEqual([
    ["rideDebrief", true],
    ["rideDebrief", false],
  ]);
  expect(save?.({ values: {}, saveNote: null })).toBeUndefined();
});

function tryingSave(answers: (() => Response)[]) {
  const puts: string[] = [];
  let i = 0;
  const fetcher: typeof fetch = async (_url, init) => {
    puts.push(init?.method ?? "GET");
    const answer = answers[Math.min(i++, answers.length - 1)];
    return answer ? answer() : new Response(null, { status: 500 });
  };
  const rejecting: typeof fetch = async (_url, init) => {
    puts.push(init?.method ?? "GET");
    throw new TypeError("Failed to fetch");
  };
  const options = (f: typeof fetch) =>
    saveSettingOptions(new QueryClient(), f, "tok", () => 7);
  return {
    puts,
    run: () => options(fetcher).mutationFn({ key: "ftp", value: 250 }),
    runThrowing: () =>
      options(rejecting).mutationFn({ key: "ftp", value: 250 }),
  };
}
const status = (s: number, body?: unknown) => () =>
  new Response(body === undefined ? null : JSON.stringify(body), { status: s });

it("1973-S1 a failing setting save is sent once and fails at once", async () => {
  const a = tryingSave([status(503)]);
  await expect(a.run()).rejects.toThrow("Could not save the setting.");
  expect(a.puts).toHaveLength(1);
  const b = tryingSave([]);
  await expect(b.runThrowing()).rejects.toThrow("Could not save the setting.");
  expect(b.puts).toHaveLength(1);
});

it("1973-S2 a refused setting says why after one call", async () => {
  const b = tryingSave([status(400, { error: "Bad setting." })]);
  await expect(b.run()).rejects.toThrow("Bad setting.");
  expect(b.puts).toHaveLength(1);
  const c = tryingSave([status(422, {})]);
  await expect(c.run()).rejects.toThrow(
    "The server would not accept this setting.",
  );
  expect(c.puts).toHaveLength(1);
});

it("1973-S3 the settings files hold no retry or timer code", () => {
  for (const f of ["./accountSettings.ts", "./AccountSettings.tsx"]) {
    const src = readFileSync(new URL(f, import.meta.url), "utf8");
    for (const w of ["saveWithTries", "pauseFor", "setTimeout"])
      expect(src).not.toContain(w);
  }
});

it("1896-S3 a failed save shows an alert and Try again", async () => {
  const library = await Library.open(memoryLibraryStore(), () => "id");
  const html = (saveFailure: { message: string; retry: () => void } | null) =>
    render(
      <SettingsScreen
        library={library}
        commands={null}
        onChange={() => undefined}
        onBack={() => undefined}
        onRunSetup={() => undefined}
        onDataChanged={() => undefined}
        signedIn
        account={{
          values: {},
          saveNote: null,
          saveFailure,
          onSaveAsync: async () => undefined,
        }}
      />,
    );
  expect(
    html({ message: "Could not save the setting.", retry: () => {} }),
  ).toMatch(
    /role="alert"[^>]*>Could not save the setting\.<\/p>\s*<button[^>]*>Try again<\/button>/,
  );
  expect(html(null)).not.toContain('role="alert"');
});

it("1896-S4 AccountSettings reports saveFailure and no longer fires save.mutate", () => {
  const src = readFileSync(
    new URL("./AccountSettings.tsx", import.meta.url),
    "utf8",
  );
  expect(src).toContain("saveFailure");
  expect(src).not.toContain("save.mutate(");
});

it("2156-S3 Settings has an AI debrief section between Season plan and Data", async () => {
  const library = await Library.open(memoryLibraryStore(), () => "id");
  const html = (signedIn: boolean) =>
    renderToStaticMarkup(
      <SettingsScreen
        library={library}
        commands={null}
        onChange={() => undefined}
        onBack={() => undefined}
        onRunSetup={() => undefined}
        onDataChanged={() => undefined}
        signedIn={signedIn}
        account={{
          values: {},
          saveNote: null,
          onSaveAsync: async () => undefined,
        }}
      />,
    );
  const on = html(true);
  const at = (h: string) => on.indexOf(`<h3>${h}</h3>`);
  expect(at("Season plan")).toBeGreaterThan(-1);
  expect(at("AI debrief")).toBeGreaterThan(at("Season plan"));
  expect(at("Data")).toBeGreaterThan(at("AI debrief"));
  const ai = on.slice(at("AI debrief"), at("Data"));
  expect(ai).toContain("After-Ride debrief");
  expect(ai).toContain("Ride numbers only: no location, name or email.");
  const priv = on.slice(at("Privacy"));
  expect(priv).not.toContain("After-Ride debrief");
  expect(priv).toContain("Crash reports");
  expect(html(false)).not.toContain("AI debrief");
});
