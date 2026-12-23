import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

const mod = await import("./SeasonPlanSteps.js").catch(() => undefined);
const SeasonPlanSteps = mod?.SeasonPlanSteps;
const empty = { name: "", date: "", start: "", end: "", targetFitness: "" };
const count = (s: string, t: string) => s.split(t).length - 1;

it("1759-S2 the first step asks what the Rider is training for", () => {
  const html = SeasonPlanSteps
    ? renderToStaticMarkup(<SeasonPlanSteps onSkip={() => undefined} />)
    : "";
  expect(html).toContain(">What are you training for this season?</legend>");
  expect(count(html, 'type="checkbox"')).toBe(4);
  expect(count(html, 'name="seasonAim"')).toBe(4);
  for (const v of ["event", "season", "base", "fit"])
    expect(html).toContain(`value="${v}"`);
  for (const t of [
    "A race or event on a date",
    "A racing season",
    "Building base miles",
    "Just staying fit",
    ">Next</button>",
    ">Skip</button>",
  ])
    expect(html).toContain(t);
  expect(html).not.toContain('name="goalName"');
});

it("1759-S3 the goals step shows only the fields each kind needs", () => {
  const html = SeasonPlanSteps
    ? renderToStaticMarkup(
        <SeasonPlanSteps
          onSkip={() => undefined}
          start={{
            step: "goals",
            goals: [
              { kind: "peak", ...empty },
              { kind: "base", ...empty },
            ],
          }}
        />,
      )
    : "";
  const parts = html.split("<fieldset");
  expect(parts.length - 1).toBe(2);
  const [, a = "", b = ""] = parts;
  for (const t of [
    ">A race or event</legend>",
    'name="goalName"',
    'name="goalDate"',
    'name="goalTarget"',
  ])
    expect(a).toContain(t);
  expect(a).not.toContain('name="goalStart"');
  expect(a).not.toContain('name="goalEnd"');
  for (const t of [
    ">Base miles</legend>",
    'name="goalName"',
    'name="goalStart"',
    'name="goalEnd"',
  ])
    expect(b).toContain(t);
  expect(b).not.toContain('name="goalDate"');
  expect(b).not.toContain('name="goalTarget"');
  for (const t of [
    ">Add another event</button>",
    ">Add another base period</button>",
    ">Back</button>",
  ])
    expect(html).toContain(t);
  expect(html).not.toContain('name="seasonAim"');
});
