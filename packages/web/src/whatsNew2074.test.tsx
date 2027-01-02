import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  lastRideDay,
  WhatsNewDialog,
  whatsNewItems,
  whatsNewOpen,
} from "./WhatsNew.js";
import { WHATS_NEW } from "./whatsNew.js";

const I = [
  { id: "c", date: "2026-12-20", kind: "fix", text: "C." },
  { id: "b", date: "2026-12-18", kind: "feature", text: "B." },
  { id: "a", date: "2026-12-10", kind: "feature", text: "A." },
] as const;

describe("2074 What's new", () => {
  it("2074-S1 items are those since the last Ride or after the one seen", () => {
    const ids = (seen: string | undefined, day: string | null) =>
      whatsNewItems({ items: I, seen, lastRideDay: day }).map((i) => i.id);
    expect([
      ids(undefined, "2026-12-15"),
      ids(undefined, "2026-12-18"),
      ids("b", "2026-12-01"),
      ids("c", "2026-12-01"),
      ids("gone", "2026-12-01"),
      ids(undefined, null),
    ]).toEqual([["b", "c"], ["b", "c"], ["c"], [], [], []]);
  });
  it("2074-S2 lastRideDay and whatsNewOpen", () => {
    const d = (date: string, load: number) => ({
      date,
      load,
      fitness: 1,
      fatigue: 1,
      form: 0,
    });
    expect([
      lastRideDay([
        d("2026-12-10", 50),
        d("2026-12-12", 0),
        d("2026-12-11", 20),
      ]),
      lastRideDay([]),
      lastRideDay(undefined),
    ]).toEqual(["2026-12-11", null, null]);
    const base = {
      account: {},
      signedIn: true,
      busy: false,
      answered: false,
      items: [I[1]],
    };
    expect([
      whatsNewOpen(base),
      whatsNewOpen({ ...base, account: undefined }),
      whatsNewOpen({ ...base, signedIn: false }),
      whatsNewOpen({ ...base, busy: true }),
      whatsNewOpen({ ...base, answered: true }),
      whatsNewOpen({ ...base, items: [] }),
    ]).toEqual([true, false, false, false, false, false]);
  });
  it("2074-S3 the dialog groups New and Fixed", () => {
    const both = renderToStaticMarkup(
      <WhatsNewDialog
        items={[I[1], I[0]]}
        today="2026-12-30"
        onGotIt={() => undefined}
      />,
    );
    for (const s of [
      'role="dialog"',
      'aria-modal="true"',
      'aria-label="What&#x27;s new"',
      "<h2>What&#x27;s new</h2>",
      ">Got it</button>",
    ])
      expect(both).toContain(s);
    expect(both).toContain("B.");
    expect(both).toContain("C.");
    expect(both.indexOf("C.")).toBeLessThan(both.indexOf("B."));
    const fixOnly = renderToStaticMarkup(
      <WhatsNewDialog
        items={[I[0]]}
        today="2026-12-30"
        onGotIt={() => undefined}
      />,
    );
    expect(fixOnly).toContain("C.");
    expect(fixOnly).not.toContain("<h3>New</h3>");
  });
});

describe("2077 What's new lists everything", () => {
  it("2077-S2 the dialog lists every item, New before Fixed, and scrolls", () => {
    const html = renderToStaticMarkup(
      <WhatsNewDialog
        items={WHATS_NEW}
        today="2026-12-30"
        onGotIt={() => undefined}
      />,
    );
    expect(html).toContain('class="dialog whats-new"');
    expect(html.match(/<li class="whats-new__item">/g)?.length).toBe(
      WHATS_NEW.length,
    );
    const css = readFileSync(
      new URL("./components.css", import.meta.url),
      "utf8",
    );
    const rule = /\.whats-new__list \{[^}]*\}/.exec(css)?.[0] ?? "";
    expect(rule).toContain("overflow-y: auto;");
    expect(rule).toContain("overscroll-behavior: contain;");
  });
  it("2077-S4 the list starts with the What's new in Settings item", () => {
    expect(WHATS_NEW[35]).toEqual({
      id: "debrief-written",
      date: "2026-12-28",
      kind: "feature",
      text: "Every Ride now has a debrief, worked out by btc itself.",
    });
    expect(WHATS_NEW.length).toBe(134);
  });
  it("2077-S6 each group is newest first and Got it saves the newest item", () => {
    const J = [
      { id: "c", date: "2026-12-20", kind: "fix", text: "C." },
      { id: "d", date: "2026-12-19", kind: "feature", text: "D." },
      { id: "b", date: "2026-12-18", kind: "feature", text: "B." },
      { id: "a", date: "2026-12-10", kind: "feature", text: "A." },
    ] as const;
    const ids = (seen: string | undefined) =>
      whatsNewItems({ items: J, seen, lastRideDay: "2026-12-01" }).map(
        (i) => i.id,
      );
    expect([ids(undefined), ids("a")]).toEqual([
      ["d", "b", "a", "c"],
      ["d", "b", "c"],
    ]);
    const app = readFileSync(new URL("./App.tsx", import.meta.url), "utf8");
    expect(app).toContain("const newest = WHATS_NEW[0];");
  });
});

it("2185-S3 the home screen line is in the list", () => {
  expect(WHATS_NEW[34]).toEqual({
    id: "home-screen",
    date: "2026-12-28",
    kind: "feature",
    text: "On a phone the Calendar is a calm home screen: each Ride is a large card with a big picture and three numbers, and today's Workout is on top with a Ride button.",
  });
});

it("2195-S4 the newest item says a swipe back, Back or the menu closes pages", () => {
  expect(WHATS_NEW.find((i) => i.id === "back-closes-pages")).toMatchObject({
    id: "back-closes-pages",
    date: "2026-12-29",
    kind: "feature",
    text: "A Ride, a Workout or your Account page now also closes with a swipe back, the browser's Back or a tap on its screen in the menu.",
  });
  expect(WHATS_NEW.length).toBe(134);
});

it("2202-S4 the newest item names the route average switch and the plain route", () => {
  const item = WHATS_NEW.find((i) => i.id === "route-average-and-plain-map");
  expect(item?.kind).toBe("feature");
  expect(item?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(item?.text).toBe(
    "A Ride's route map can colour by a 3 or 30 second average, and still shows the route when the street map cannot load.",
  );
});

it("2204-S4 the newest item names the route point readout", () => {
  const item = WHATS_NEW.find((i) => i.id === "route-point-readout");
  expect(item?.kind).toBe("feature");
  expect(item?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(item?.text).toBe(
    "Tap or click a Ride's route, or use the slider under the map, to see the power, heart rate and speed at that point.",
  );
});

it("2192-S3 the Calendar upload menu item comes before the home screen line", async () => {
  const { WHATS_NEW } = await import("./whatsNew.js");
  expect(WHATS_NEW.filter((i) => i.id === "calendar-upload-menu")).toHaveLength(
    1,
  );
  expect(WHATS_NEW.find((i) => i.id === "calendar-upload-menu")).toMatchObject({
    id: "calendar-upload-menu",
    date: "2026-12-29",
    kind: "feature",
    text: "The Calendar's main menu now has Upload FIT files, and on a phone a day with a Ride shows only its Ride cards, each with its own menu.",
  });
  expect(
    WHATS_NEW.findIndex((i) => i.id === "calendar-upload-menu"),
  ).toBeLessThan(WHATS_NEW.findIndex((i) => i.id === "home-screen"));
});

it("2208-S4 the street map retry line is in the list", () => {
  const item = WHATS_NEW.find((i) => i.id === "street-map-retry");
  expect(item?.kind).toBe("fix");
  expect(item?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(item?.text).toBe(
    "A Ride's street map no longer loses its streets when one piece fails to load, tries again by itself, and has a Try again button.",
  );
});

it("2209-S1 a phone week's line of totals leaves 12px below it", () => {
  const css = readFileSync(new URL("./calendar.css", import.meta.url), "utf8");
  const tokens = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
  const rule = /\.calendar-week-line\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
  const margin = /margin:\s*0 0 var\(--(space-\d+)\)/.exec(rule)?.[1] ?? "";
  const px = new RegExp(`--${margin || "none"}:\\s*(\\d+)px`).exec(tokens)?.[1];
  expect(px).toBe("12");
});

it("2212-S4 the newest item names the swipe back fix", () => {
  const item = WHATS_NEW.find((i) => i.id === "back-no-flicker");
  expect(item?.kind).toBe("fix");
  expect(item?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(item?.text).toBe(
    "Going back with a swipe now shows the screen and its menu item at once, with no flash of the screen you left.",
  );
});

it("2213-S4 the newest item names the route shape on the Calendar cards", () => {
  const item = WHATS_NEW.find((i) => i.id === "calendar-route-shape");
  expect(item?.kind).toBe("feature");
  expect(item?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(item?.text).toBe(
    "Outdoor Ride cards on the Calendar now show the shape of the route, coloured by effort, in place of the power picture.",
  );
});

it("2216-S4 the newest item names the street map on the phone Calendar cards", () => {
  const item = WHATS_NEW.find((i) => i.id === "calendar-street-map");
  expect(item?.kind).toBe("feature");
  expect(item?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(item?.text).toBe(
    "On a phone, outdoor Ride cards on the Calendar now show the route on a street map, coloured by effort.",
  );
});

it("2232-S3 the newest item names the calmer Ride page", () => {
  expect(WHATS_NEW.find((i) => i.id === "calm-ride-page")).toMatchObject({
    id: "calm-ride-page",
    date: "2026-12-29",
    kind: "feature",
    text: "A Ride's page is calmer: a short summary under the three numbers, what the Ride built, and More numbers that opens for the rest.",
  });
});

const src = (f: string) =>
  readFileSync(new URL(`./${f}`, import.meta.url), "utf8");

it("2235-S1 the Ride page spaces the map, name and numbers as approved", () => {
  const css = src("history.css");
  expect(css).toContain(
    ".ride-page .ride-card-numbers {\n  margin-top: var(--space-4);",
  );
  expect(css).toContain(".ride-page .ride-debrief h3 + p {\n  margin-top: 0;");
  expect(css).toContain("margin: calc(var(--space-4) + var(--space-1)) 0 0;");
});

it("2235-S2 the Ride map's credit sits on the map in glass, beside glass controls", () => {
  const css = src("history.css");
  expect(src("tokens.css")).toContain(
    "--color-map-glass: rgba(23, 26, 35, 0.85);",
  );
  expect(src("tokens.css")).toContain(
    "--color-map-glass: rgba(255, 255, 255, 0.85);",
  );
  expect(css).toMatch(
    /\.ride-map-credit \{[^}]*position: absolute;[^}]*bottom: 0;[^}]*background: var\(--color-map-glass\)/,
  );
  expect(css).toMatch(
    /\.ride-map-view \.ride-page-back,[^{]*\{[^}]*background: var\(--color-map-glass\);[^}]*border: 0;/,
  );
  expect(css).toMatch(
    /@media \(max-width: 800px\) \{\s*\.ride-map-view \.ride-map-box \.maplibregl-ctrl-group \{\s*display: none;/,
  );
});

it("2235-S3 the Calendar card's credit sits inside the street map box in glass", () => {
  const tsx = src("CardRouteMap.tsx");
  expect(tsx).toMatch(
    /className="calendar-card-map">\s*<span\s+ref=\{box\}[\s\S]*?role="img"[\s\S]*?\/>\s*<span className="calendar-card-map-credit"/,
  );
  expect(src("calendar.css")).toMatch(
    /\.calendar-card-map-credit \{[^}]*position: absolute;[^}]*bottom: 0;[^}]*background: var\(--color-map-glass\)/,
  );
});

it("2241-S2 the newest item names the roomier big-screen Calendar", () => {
  expect(WHATS_NEW[23]).toMatchObject({
    id: "calendar-big-screen",
    date: "2026-12-29",
    kind: "feature",
    text: "On a computer the Calendar's week is roomier: each Ride is a larger card with three numbers, and clicking it opens the Ride.",
  });
  expect(WHATS_NEW.length).toBe(134);
});

it("2248-S3 the newest item names the app opening when the connection fails", () => {
  expect(WHATS_NEW[22]).toMatchObject({
    id: "opens-when-connection-fails",
    date: "2026-12-29",
    kind: "fix",
    text: "The app opens again on a phone when the connection fails, instead of showing a Safari error page.",
  });
  expect(WHATS_NEW.length).toBe(134);
});

describe("2261 What's new fits the window", () => {
  const css = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8");
  it("2261-S3 the dialog is a wide column with a scrolling list and a fixed Got it", () => {
    const html = renderToStaticMarkup(
      <WhatsNewDialog
        items={[I[1], I[0]]}
        today="2026-12-30"
        onGotIt={() => undefined}
      />,
    );
    expect(html).toContain('class="dialog whats-new"');
    expect(html).toContain(
      '<h2>What&#x27;s new</h2><div class="whats-new__list whats-new__list--quiet" tabindex="0" role="region" aria-label="Changes"><section class="whats-new__day"><h3 class="whats-new__date">',
    );
    expect(html).toContain(
      '</ul></section></div><div class="whats-new__actions"><button type="button" class="btn btn--primary">Got it</button></div>',
    );
    expect(html).not.toContain("onboarding");
    const rule =
      /\.whats-new \{[^}]*\}/.exec(css("./components.css"))?.[0] ?? "";
    for (const d of [
      "display: flex;",
      "flex-direction: column;",
      "width: min(100% - var(--space-4) * 2, 960px);",
      "max-width: none;",
      "max-height: calc(100dvh - var(--space-4) * 2);",
    ])
      expect(rule).toContain(d);
    const list =
      /\.whats-new__list \{[^}]*\}/.exec(css("./components.css"))?.[0] ?? "";
    expect(list).toContain("min-height: 0;");
    const on = /\.onboarding \{[^}]*\}/.exec(css("./forms.css"))?.[0] ?? "";
    expect(on).toContain("width: min(100% - var(--space-4) * 2, 480px);");
  });
  it("2261-S4 the newest item names the fit", () => {
    expect(WHATS_NEW[21]).toMatchObject({
      id: "whats-new-fits-the-window",
      date: "2026-12-30",
      kind: "fix",
      text: "What's new now uses the width of a big screen, and its Got it button stays in view while the list scrolls.",
    });
    expect(WHATS_NEW.length).toBe(134);
  });
  it("2269-S1 the three untrue AI lines are gone", () => {
    expect(
      WHATS_NEW.filter((i) =>
        ["debrief-off", "ride-debrief", "own-ai-tool"].includes(i.id),
      ),
    ).toEqual([]);
    expect(
      WHATS_NEW.filter((i) => /\bAI\b/.test(i.text)).map((i) => i.id),
    ).toEqual([
      "ai-tools-remove-plan",
      "ai-tools-plan-calendar",
      "ai-tools-add-workouts",
      "ai-coach-today",
      "ai-tools-read-more",
      "ai-tool-reads-rides",
    ]);
    expect(WHATS_NEW.find((i) => i.id === "debrief-written")).toEqual({
      id: "debrief-written",
      date: "2026-12-28",
      kind: "feature",
      text: "Every Ride now has a debrief, worked out by btc itself.",
    });
    expect(WHATS_NEW[21]?.id).toBe("whats-new-fits-the-window");
    expect(WHATS_NEW.length).toBe(134);
  });
});

it("2287-S4 the newest item says Ride today works on more Rides", () => {
  expect(WHATS_NEW[19]).toMatchObject({
    id: "ride-today-rebuilt",
    date: "2026-12-30",
    kind: "feature",
    text: "Ride today now also works on Rides brought in from another app and on outdoor Rides, with a Workout rebuilt from the power you held.",
  });
  expect(WHATS_NEW[20]?.id).toBe("ai-tool-reads-rides");
  expect(WHATS_NEW.length).toBe(134);
});

it("2304-S1 the newest item says AI tools read more and Settings has a Remove", () => {
  const { date, ...rest } = WHATS_NEW[18] ?? { date: "" };
  expect(rest).toEqual({
    id: "ai-tools-read-more",
    kind: "feature",
    title: "AI tools read more; Remove in Settings",
    text: "AI tools connected to btc now also read your saved and planned Workouts, Fitness forecast and Ride laps, and Settings lists each one with a Remove.",
  });
  expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(date >= "2026-12-30").toBe(true);
  expect(WHATS_NEW[19]?.id).toBe("ride-today-rebuilt");
  expect(WHATS_NEW.length).toBe(134);
});

describe("2295 What's new shows a title and sentence per day", () => {
  const t1 = {
    id: "t1",
    date: "2026-12-30",
    kind: "feature",
    title: "Bigger maps",
    text: "Maps are bigger.",
  } as const;
  const t2 = {
    id: "t2",
    date: "2026-12-29",
    kind: "fix",
    title: "Back works",
    text: "Back works again.",
  } as const;
  const t3 = {
    id: "t3",
    date: "2026-12-20",
    kind: "feature",
    text: "Old line.",
  } as const;
  it("2295-S1 each day is a section with a title and a sentence", () => {
    const html = renderToStaticMarkup(
      <WhatsNewDialog
        items={[t1, t3, t2]}
        today="2026-12-30"
        onGotIt={() => undefined}
      />,
    );
    const parts = [
      '<section class="whats-new__day"><h3 class="whats-new__date">Today</h3><ul class="whats-new__items"><li class="whats-new__item"><span class="whats-new__title">Bigger maps</span><span class="whats-new__text">Maps are bigger.</span></li></ul></section>',
      '<h3 class="whats-new__date">Yesterday</h3><ul class="whats-new__items"><li class="whats-new__item"><span class="whats-new__title">Back works <span class="whats-new__fixed">Fixed</span></span><span class="whats-new__text">Back works again.</span></li></ul>',
      '<h3 class="whats-new__date">20 December 2026</h3><ul class="whats-new__items"><li class="whats-new__item"><span class="whats-new__text">Old line.</span></li></ul>',
    ];
    let at = -1;
    for (const p of parts) {
      const i = html.indexOf(p);
      expect(i).toBeGreaterThan(at);
      at = i;
    }
    expect(html).not.toContain("<h3>New</h3>");
    expect(html).not.toContain("<h3>Fixed</h3>");
    const one = renderToStaticMarkup(
      <WhatsNewDialog
        items={[t1]}
        today="2026-12-30"
        onGotIt={() => undefined}
      />,
    );
    expect(one).toContain(
      '<ul class="whats-new__items"><li class="whats-new__item"><span class="whats-new__title">Bigger maps</span>',
    );
    expect(one).not.toContain("<h3");
  });
  it("2295-S2 recent items have short titles and the button is full width", () => {
    for (const i of WHATS_NEW.filter((w) => w.date >= "2026-12-29")) {
      expect(typeof i.title).toBe("string");
      expect(i.title?.length).toBeGreaterThanOrEqual(1);
      expect(i.title?.length).toBeLessThanOrEqual(40);
    }
    for (const i of WHATS_NEW.filter((w) => w.date < "2026-12-29"))
      expect(i.title).toBeUndefined();
    const css = readFileSync(
      new URL("./components.css", import.meta.url),
      "utf8",
    );
    expect(/\.whats-new__items \{[^}]*\}/.exec(css)?.[0]).toContain(
      "list-style: none;",
    );
    const act = /\.whats-new__actions \.btn \{[^}]*\}/.exec(css)?.[0] ?? "";
    expect(act).toContain("width: 100%;");
    expect(act).toContain("min-height: 44px;");
  });
});

it("2302-S1 on a phone the dialog is a bottom sheet and on a computer a card", () => {
  const html = renderToStaticMarkup(
    <WhatsNewDialog
      items={[I[0]]}
      today="2026-12-30"
      onGotIt={() => undefined}
    />,
  );
  expect(
    html.startsWith('<div class="dialog-backdrop whats-new-backdrop">'),
  ).toBe(true);
  const c = readFileSync(new URL("./components.css", import.meta.url), "utf8");
  const media =
    /@media \(max-width: 1023px\) \{([\s\S]*?)\n\}/.exec(c)?.[1] ?? "";
  const rule = /\.whats-new \{[^}]*\}/.exec(media)?.[0] ?? "";
  for (const d of [
    "width: 100%;",
    "border-radius: var(--radius-lg) var(--radius-lg) 0 0;",
    "padding-bottom: calc(var(--space-5) + env(safe-area-inset-bottom, 0px));",
    "animation: whats-new-up var(--motion-base) ease-out;",
  ])
    expect(rule).toContain(d);
  expect(
    /@keyframes whats-new-up \{\s*from \{[^}]*transform: translateY\(100%\);/.test(
      c,
    ),
  ).toBe(true);
});

describe("2311 What's new list", () => {
  it("2311-S1 the list has bold titles, quiet text, lines and a Fixed label", () => {
    const css = readFileSync(
      new URL("./components.css", import.meta.url),
      "utf8",
    );
    const rule = (sel: string) =>
      new RegExp(`${sel.replace(/[.+]/g, "\\$&")} \\{[^}]*\\}`).exec(
        css,
      )?.[0] ?? "";
    expect(rule(".whats-new__title")).toContain("font-weight: 700;");
    expect(rule(".whats-new__text")).toContain("color: var(--color-muted);");
    expect(rule(".whats-new__item + .whats-new__item")).toContain(
      "border-top: 1px solid var(--color-border-subtle);",
    );
    const f = rule(".whats-new__fixed");
    for (const d of [
      "display: inline-block;",
      "font-size: var(--text-sm);",
      "font-weight: 400;",
      "padding: 0 var(--space-1);",
      "border: 1px solid var(--color-border);",
      "border-radius: var(--radius-sm);",
    ])
      expect(f).toContain(d);
  });
  it("2311-S2 a day heading shows for one day when opened from Settings", () => {
    const d1 = {
      id: "d1",
      date: "2026-12-30",
      kind: "feature",
      title: "Bigger maps",
      text: "Maps are bigger.",
    } as const;
    const d2 = {
      id: "d2",
      date: "2026-12-30",
      kind: "fix",
      title: "Back works",
      text: "Back works again.",
    } as const;
    const html = renderToStaticMarkup(
      <WhatsNewDialog
        items={[d1, d2]}
        today="2026-12-30"
        onGotIt={() => undefined}
      />,
    );
    const head =
      '<section class="whats-new__day"><h3 class="whats-new__date">Today</h3><ul class="whats-new__items">';
    expect(html.split(head).length - 1).toBe(1);
    const s = renderToStaticMarkup(
      <WhatsNewDialog
        items={[d1]}
        today="2026-12-30"
        onGotIt={() => undefined}
        onClose={() => undefined}
      />,
    );
    expect(s).toContain('<h3 class="whats-new__date">Today</h3>');
  });
});

it("2363-S1 the newest item says an AI tool can add Workouts once the Rider turns on the switch", () => {
  const { date, ...rest } = WHATS_NEW[16] ?? { date: "" };
  expect(rest).toEqual({
    id: "ai-tools-add-workouts",
    kind: "feature",
    title: "Your AI tool can add Workouts",
    text: "Turn on Let AI tools add Workouts and plans in Settings, AI tools, and your AI tool can save Workouts to btc and tidy up the ones it made.",
  });
  expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(date >= "2026-12-31").toBe(true);
  expect(WHATS_NEW[17]?.id).toBe("ai-coach-today");
  expect(WHATS_NEW.length).toBe(134);
});

it("2371-S4 the newest item says an AI tool can plan the Calendar", () => {
  const { date, ...rest } = WHATS_NEW[15] ?? { date: "" };
  expect(rest).toEqual({
    id: "ai-tools-plan-calendar",
    kind: "feature",
    title: "Your AI tool can plan your Calendar",
    text: "With Let AI tools add Workouts and plans on, your AI tool can plan the coming weeks on your Calendar, filling only empty days.",
  });
  expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(date >= "2026-12-31").toBe(true);
  expect(WHATS_NEW[16]?.id).toBe("ai-tools-add-workouts");
  expect(WHATS_NEW.length).toBe(134);
});

it("2340-S3 the AI coach item is second, after the add Workouts item", () => {
  const item = WHATS_NEW[17];
  expect(item?.id).toBe("ai-coach-today");
  expect(item?.title).toBe("Ask your AI tool what to do today");
});

it("2406-S3 the newest item names the coming weeks", async () => {
  const { WHATS_NEW: items } = await import("./whatsNew.js");
  expect(items[12]).toEqual({
    id: "calendar-coming-weeks",
    date: "2027-01-01",
    kind: "feature",
    title: "See your coming weeks on the Calendar",
    text: "Swipe down on the Calendar to see every week you have planned.",
  });
});

it("2419-S4 the newest item says Ride is on today's Workout only", async () => {
  const { WHATS_NEW: items } = await import("./whatsNew.js");
  expect(items[9]).toEqual({
    id: "calendar-ride-today-only",
    date: "2027-01-01",
    kind: "feature",
    title: "Ride is on today's Workout only",
    text: "Only today's Workout has a Ride button.",
  });
});

it("2417-S2 the item naming what each coming week will do is kept", async () => {
  const { WHATS_NEW: items } = await import("./whatsNew.js");
  expect(items[10]).toEqual({
    id: "calendar-week-predictions",
    date: "2027-01-01",
    kind: "feature",
    title: "What each coming week will do",
    text: "Each coming week shows its planned time, Load and the Fitness you will reach.",
  });
});

it("2432-S4 the newest item names the clearer zone colours", () => {
  expect(WHATS_NEW[8]).toEqual({
    id: "zone-colours-per-mode",
    date: "2027-01-01",
    kind: "feature",
    title: "Clearer zone colours",
    text: "Zone colours are brighter and easier to tell apart, in light and dark mode.",
  });
});

it("2434-S4 the newest item names the dated days", () => {
  expect(WHATS_NEW[7]).toEqual({
    id: "calendar-dated-days",
    date: "2027-01-01",
    kind: "feature",
    title: "Every day has its date beside it",
    text: "On a phone, every day has its date beside it, and today stands out.",
  });
});

it("2455-S3 the newest item names Planned Workouts on intervals.icu", () => {
  expect(WHATS_NEW[6]).toEqual({
    id: "intervals-calendar",
    date: "2027-01-02",
    kind: "feature",
    title: "Planned Workouts on intervals.icu",
    text: "Turn it on in Settings, Connections.",
  });
});

it("2460-S4 the second item names the zone colours on a computer's Calendar", () => {
  expect(WHATS_NEW[5]).toEqual({
    id: "calendar-zone-days",
    date: "2027-01-02",
    kind: "feature",
    title: "Zone colours on a computer's Calendar",
    text: "On a computer, each coming planned day has a bar in its zone colour and names its zone.",
  });
});

it("2462-S4 the second item names the same text size in every week", () => {
  expect(WHATS_NEW[4]).toEqual({
    id: "iphone-text-size",
    date: "2027-01-02",
    kind: "feature",
    title: "Same text size in every week",
    text: "On an iPhone, the Calendar's text is the same size in every week.",
  });
});

it("2462-S1 tokens.css has an html rule fixing the text size adjust at 100%", () => {
  const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
  const body = /(?:^|\n)html \{([^}]*)\}/.exec(css)?.[1];
  expect(body).toBeDefined();
  expect(body).toContain("-webkit-text-size-adjust: 100%;");
  expect(body).toContain("text-size-adjust: 100%;");
});

it("2462-S2 only tokens.css sets text-size-adjust, never none", () => {
  const dir = fileURLToPath(new URL(".", import.meta.url));
  const files = readdirSync(dir).filter((f) => f.endsWith(".css"));
  const using = files.filter((f) =>
    readFileSync(join(dir, f), "utf8").includes("text-size-adjust"),
  );
  expect(using).toEqual(["tokens.css"]);
  for (const f of using) {
    expect(readFileSync(join(dir, f), "utf8")).not.toMatch(
      /text-size-adjust:\s*none/,
    );
  }
});

it("2465-S4 the newest item names the phone week headings", () => {
  expect(WHATS_NEW[3]).toEqual({
    id: "phone-week-headings",
    date: "2027-01-02",
    kind: "feature",
    title: "Week headings on a phone are one line",
    text: "On a phone, this week's Load no longer counts planned Workouts twice, and each week's heading is one short line.",
  });
});

it("2485-S3 the newest item names the Ride chart steps", () => {
  expect(WHATS_NEW[0]).toEqual({
    id: "ride-chart-steps",
    date: "2027-01-02",
    kind: "feature",
    title: "Ride charts show each Step",
    text: "Each Ride's chart on the Calendar shows its ramps and intervals as you rode them, with sharp edges and no noise.",
  });
});
