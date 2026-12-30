import { expect, test } from "@playwright/test";
import { fakeAccount, layoutFaults } from "./helpers";

const gpt = Date.UTC(2026, 11, 30, 8, 0);
const claude = Date.UTC(2026, 11, 29, 9, 30);

test.use({ viewport: { width: 390, height: 844 } });

test("2304-S3 the AI tools list shows, Remove confirms and the tool stays gone after a reload", async ({
  page,
}) => {
  await fakeAccount(page, {
    aiTools: [
      { clientId: "cl_gpt", name: "", lastUsedAt: gpt },
      { clientId: "cl_claude", name: "Claude", lastUsedAt: claude },
    ],
  });
  const deletes: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "DELETE" && r.url().includes("/api/ai-tools")) {
      const u = new URL(r.url());
      deletes.push(u.pathname + u.search);
    }
  });
  const [a, b] = await page.evaluate(
    ([x, y]) => [
      new Date(x ?? 0).toLocaleString(),
      new Date(y ?? 0).toLocaleString(),
    ],
    [gpt, claude],
  );
  await page.goto("/settings");
  const titles = () =>
    page.locator("details.section > summary h3").allTextContents();
  await expect
    .poll(async () => {
      const all = await titles();
      return all[all.indexOf("Connections") + 1];
    })
    .toBe("AI tools");

  const open = async () => {
    const section = page.locator("details.section", {
      has: page.getByRole("heading", { name: "AI tools" }),
    });
    await section.locator("summary").click();
    return section;
  };
  const section = await open();
  await expect(section).toContainText(
    "AI tools that have read your btc account. A tool you approved that has not used your account yet is not shown.",
  );
  await expect(section).toContainText(
    "Remove stops a tool at btc. Its approval stays with the sign-in service, where you can remove it too.",
  );
  const items = section.getByRole("listitem");
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText("Unnamed AI tool");
  await expect(items.nth(0)).toContainText(`Last used ${a}`);
  await expect(items.nth(1)).toContainText("Claude");
  await expect(items.nth(1)).toContainText(`Last used ${b}`);
  const remove = page.getByRole("button", { name: "Remove Claude" });
  expect((await remove.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(await layoutFaults(page)).toEqual([]);

  await remove.click();
  const dialog = page.getByRole("dialog", { name: "Confirm" });
  await expect(dialog).toContainText(
    "Remove Claude? btc stops answering it from now on. Its approval stays with the sign-in service.",
  );
  await dialog.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(items).toHaveCount(1);
  await expect(items.nth(0)).toContainText("Unnamed AI tool");
  expect(deletes).toEqual(["/api/ai-tools?clientId=cl_claude"]);
  expect(
    await section.evaluate((el) => el.contains(document.activeElement)),
  ).toBe(true);

  await page.reload();
  const again = await open();
  await expect(again.getByRole("listitem")).toHaveCount(1);
});

const separated = async (page: import("@playwright/test").Page) => {
  await fakeAccount(page, {
    aiTools: [
      {
        clientId: "cl_long",
        name: "My research assistant with a long name",
        lastUsedAt: gpt,
      },
      { clientId: "cl_claude", name: "Claude", lastUsedAt: claude },
    ],
  });
  await page.goto("/settings");
  const section = page.locator("details.section", {
    has: page.getByRole("heading", { name: "AI tools" }),
  });
  await section.locator("summary").click();
  const items = section.getByRole("listitem");
  await expect(items).toHaveCount(2);
  const names = ["My research assistant with a long name", "Claude"];
  for (const [i, name] of names.entries()) {
    const item = items.nth(i);
    const btn = item.getByRole("button", { name: `Remove ${name}` });
    const b = await btn.boundingBox();
    const l = await item.locator(".ai-tools__label").boundingBox();
    if (!b || !l) throw new Error("missing box");
    expect(b.y).toBeLessThan(l.y + l.height);
    expect(b.y + b.height).toBeGreaterThan(l.y);
    expect(b.x).toBeGreaterThanOrEqual(l.x + l.width);
    expect(b.height).toBeGreaterThanOrEqual(44);
    const css = await item.evaluate((el) => {
      const c = getComputedStyle(el);
      return [
        c.borderTopStyle,
        c.borderTopWidth,
        c.paddingTop,
        c.paddingBottom,
      ];
    });
    if (i === 0) expect(css[0]).toBe("none");
    else {
      expect(css[0]).toBe("solid");
      expect(css[1]).toBe("1px");
    }
    expect(parseFloat(css[2] ?? "0")).toBeGreaterThanOrEqual(8);
    expect(parseFloat(css[3] ?? "0")).toBeGreaterThanOrEqual(8);
  }
  expect(await layoutFaults(page)).toEqual([]);
};

test("2310-S1 each AI tool is a separated row with Remove beside its name", async ({
  page,
}) => {
  await separated(page);
});

test("2310-S2 the separated rows hold on a wide dark screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ colorScheme: "dark" });
  await separated(page);
});
