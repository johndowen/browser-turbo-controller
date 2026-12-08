import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mod = await import("./accountConnections.js").catch(() => undefined);

const memory = () => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
};

let device: ReturnType<typeof memory>;
beforeEach(() => {
  device = memory();
  vi.stubGlobal("localStorage", device);
});
afterEach(() => vi.unstubAllGlobals());

// The account: one list of Settings records, shared by two devices.
const account = () => {
  const rows = new Map<string, { key: string; value: unknown; at: number }>();
  const fetcher: typeof fetch = async (_url, init) => {
    if (init?.method === "PUT") {
      const body = JSON.parse(String(init.body));
      rows.set(body.key, body);
      return new Response("{}", { status: 200 });
    }
    return new Response(JSON.stringify({ settings: [...rows.values()] }), {
      status: 200,
    });
  };
  return { rows, fetcher };
};

const tokens = { accessToken: "a", refreshToken: "r", expiresAt: 5 };

it("1128-S1 old Settings sync state is removed and device-only Settings are kept", () => {
  device.setItem("records:settings", "[]");
  device.setItem("records-outbox:settings.outbox", "[]");
  device.setItem("records-confirmed:settings", "{}");
  device.setItem("settings-sync", "{}");
  device.setItem("turbo-theme", "dark");
  mod?.removeSettingsSyncState(device);
  expect([...device.data.keys()]).toEqual(["turbo-theme"]);
});

it("1128-S2 a connection made on one device shows on a second device, and a disconnect too", async () => {
  const { fetcher, rows } = account();
  const first = memory();
  const second = memory();
  first.setItem("spotify-sign-in", JSON.stringify(tokens));
  await mod?.pushConnection({
    fetcher,
    token: "t",
    key: "spotifyTokens",
    storage: first,
    now: () => 10,
  });
  expect(rows.get("spotifyTokens")?.value).toEqual(tokens);
  await mod?.pullConnections({ fetcher, token: "t", storage: second });
  expect(second.getItem("spotify-sign-in")).toBe(JSON.stringify(tokens));

  first.removeItem("spotify-sign-in");
  await mod?.pushConnection({
    fetcher,
    token: "t",
    key: "spotifyTokens",
    storage: first,
    now: () => 20,
  });
  await mod?.pullConnections({ fetcher, token: "t", storage: second });
  expect(second.getItem("spotify-sign-in")).toBeNull();
});

it("1128-S2 an intervals.icu connection is read from the account", async () => {
  const { fetcher, rows } = account();
  rows.set("intervals", {
    key: "intervals",
    value: { athleteId: "i1", apiKey: "k" },
    at: 5,
  });
  const found = await mod?.pullConnections({
    fetcher,
    token: "t",
    storage: memory(),
  });
  expect(found?.intervals).toEqual({ athleteId: "i1", apiKey: "k" });
});
