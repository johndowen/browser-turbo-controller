import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

const mod: Record<string, unknown> = await import("./ScreenHeader.js").catch(
  () => ({}),
);
const ScreenHeader =
  typeof mod.ScreenHeader === "function" ? mod.ScreenHeader : null;
const AccountContext = mod.AccountContext as React.Context<unknown> | undefined;

const render = (who: string | null, action?: string) => {
  if (!ScreenHeader || !AccountContext) return "";
  const Header = ScreenHeader as (
    p: Record<string, unknown>,
  ) => React.ReactNode;
  const Provider = AccountContext.Provider;
  return renderToStaticMarkup(
    <Provider value={{ who, open: () => undefined }}>
      <Header
        title="Calendar"
        action={action ? <button type="button">{action}</button> : null}
      />
    </Provider>,
  );
};

it("1005-S1 the header shows the screen name and no subtitle", () => {
  const html = render(null);
  expect(html).toContain("Calendar");
  expect(html).not.toContain("tagline");
  expect(html).toContain("screen-header");
});

it("1005-S2 a signed-in Rider sees Signed in as <name> on the account icon", () => {
  expect(render("Sam")).toContain('aria-label="Signed in as Sam"');
});

it("1005-S2 a signed-out Rider sees Not signed in on the account icon", () => {
  expect(render(null)).toContain('aria-label="Not signed in"');
});

it("1005-S3 the action is a small icon button in the header", () => {
  const html = render(null, "Plan a Workout");
  expect(html).toContain("Plan a Workout");
  expect(html).not.toContain("btn--primary");
});
