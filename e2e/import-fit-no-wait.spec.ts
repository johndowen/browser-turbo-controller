import { expect, type Page, test } from "@playwright/test";
import { completeSetup, mainMenu } from "./helpers";

const FIT_EPOCH_MS = Date.UTC(1989, 11, 31);
const START = Math.round((Date.UTC(2026, 10, 1, 8) - FIT_EPOCH_MS) / 1000);

const crc16 = (bytes: number[]): number => {
  const table = [
    0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001,
    0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400,
  ];
  let crc = 0;
  for (const byte of bytes) {
    let tmp = table[crc & 0xf] ?? 0;
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ (table[byte & 0xf] ?? 0);
    tmp = table[crc & 0xf] ?? 0;
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ (table[(byte >> 4) & 0xf] ?? 0);
  }
  return crc;
};
const le = (v: number, n: number) =>
  Array.from({ length: n }, (_, i) => Math.floor(v / 2 ** (8 * i)) & 0xff);

const fitFile = (serial: number, seconds: number): Buffer => {
  const body: number[] = [];
  body.push(0x40, 0, 0, 0, 0, 3, 0, 1, 0x00, 3, 4, 0x8c, 4, 4, 0x86);
  body.push(0, 4, ...le(serial, 4), ...le(START, 4));
  body.push(
    0x41,
    0,
    0,
    20,
    0,
    4,
    253,
    4,
    0x86,
    3,
    1,
    2,
    5,
    4,
    0x86,
    7,
    2,
    0x84,
  );
  for (let t = 0; t < seconds; t++)
    body.push(1, ...le(START + t, 4), 130, ...le(t * 500, 4), ...le(200, 2));
  const header = [
    14,
    0x20,
    ...le(2132, 2),
    ...le(body.length, 4),
    0x2e,
    0x46,
    0x49,
    0x54,
  ];
  header.push(...le(crc16(header), 2));
  const all = [...header, ...body];
  return Buffer.from([...all, ...le(crc16(all), 2)]);
};

const signedIn = async (page: Page) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "fake-auth",
      JSON.stringify({ email: "rider@example.com" }),
    );
  });
  await page.route("**/api/me", (route) =>
    route.fulfill({ json: { userId: "fake-user" } }),
  );
};

const importFit = async (page: Page) => {
  await completeSetup(page);
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await page.locator("summary", { hasText: /^Data$/ }).click();
  await page.locator('input[type="file"][accept=".fit"]').setInputFiles({
    name: "ride.fit",
    mimeType: "application/octet-stream",
    buffer: fitFile(4242, 60),
  });
};

test("1002-S1 a signed-in Rider whose account does not answer imports a FIT file at once with no message about synced Rides", async ({
  page,
}) => {
  await signedIn(page);
  await page.route("**/api/records-*", () => new Promise<void>(() => {}));
  await importFit(page);
  const results = page.getByRole("list", { name: "Import results" });
  await expect(results).toContainText("ride.fit: Imported");
  await expect(page.getByText(/synced Rides/)).toHaveCount(0);
});

test("1002-S2 importing a FIT file starts no sync of Rides first and the sync after sends the Ride to the account", async ({
  page,
}) => {
  await signedIn(page);
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const puts: string[] = [];
  await page.route("**/api/records-rides**", async (route) => {
    const request = route.request();
    if (request.method() === "PUT") {
      puts.push(request.url());
      return route.fulfill({ json: { ok: true, version: 1 } });
    }
    await gate;
    return route.fulfill({ json: { rides: [] } });
  });
  await page.route(
    (url) =>
      url.pathname.startsWith("/api/records-") &&
      url.pathname !== "/api/records-rides",
    (route) =>
      route.fulfill({
        json: {
          records: [],
          rides: [],
          settings: [{ key: "seasonPlanAsked", value: true, at: 1 }],
        },
      }),
  );
  await importFit(page);
  await expect(
    page.getByRole("list", { name: "Import results" }),
  ).toContainText("ride.fit: Imported");
  await expect.poll(() => puts.length).toBeGreaterThan(0);
  release();
});
