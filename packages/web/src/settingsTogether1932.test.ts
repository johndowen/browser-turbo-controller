import { onlineManager } from "@tanstack/react-query";
import type { SettingValues } from "@turbo/core";
import { expect, it } from "vitest";
import type { SettingChange } from "./accountSettings.js";

const accountSettings = await import("./accountSettings.js");
const saverModule: unknown = await import("./settingsSaver.js").catch(
  () => undefined,
);

type Saver = {
  save(changes: readonly { key: string; value: unknown }[], at: number): void;
  retry(): void;
  view(): unknown;
};
type Send = (changes: readonly SettingChange[]) => Promise<SettingValues>;

function makeSaver(send: Send): Saver | undefined {
  const make =
    typeof saverModule === "object" && saverModule !== null
      ? Reflect.get(saverModule, "settingsSaver")
      : undefined;
  return typeof make === "function" ? make(send) : undefined;
}

const settle = () => new Promise<void>((r) => setImmediate(r));

it("1932-S1 changes made during a save go together in the next one", async () => {
  const sent: SettingChange[][] = [];
  const resolvers: ((v: SettingValues) => void)[] = [];
  const saver = makeSaver((changes) => {
    sent.push([...changes]);
    return new Promise<SettingValues>((r) => resolvers.push(r));
  });
  saver?.save([{ key: "ftp", value: 250 }], 1000);
  saver?.save([{ key: "riderWeight", value: 70 }], 1100);
  saver?.save([{ key: "riderWeight", value: 71 }], 1200);
  saver?.save([{ key: "ftp", value: 260 }], 1300);
  resolvers[0]?.({ ftp: 250 });
  await settle();
  expect(sent).toEqual([
    [{ key: "ftp", value: 250, at: 1000 }],
    [
      { key: "ftp", value: 260, at: 1300 },
      { key: "riderWeight", value: 71, at: 1200 },
    ],
  ]);
});

it("1932-S2 a failed save is kept and Try again sends it all once", async () => {
  const sent: SettingChange[][] = [];
  let n = 0;
  const saver = makeSaver((changes) => {
    sent.push([...changes]);
    return n++ === 0
      ? Promise.reject(new Error("Could not save the setting."))
      : Promise.resolve({ ftp: 250, riderWeight: 70 });
  });
  saver?.save(
    [
      { key: "ftp", value: 250 },
      { key: "riderWeight", value: 70 },
    ],
    1000,
  );
  await settle();
  const both = [
    { key: "ftp", value: 250, at: 1000 },
    { key: "riderWeight", value: 70, at: 1000 },
  ];
  expect(sent).toHaveLength(1);
  expect(saver?.view()).toEqual({
    saving: false,
    failure: "Could not save the setting.",
    unsaved: both,
  });
  saver?.retry();
  await settle();
  expect(sent).toEqual([both, both]);
  expect(saver?.view()).toEqual({ saving: false, failure: null, unsaved: [] });
});

it("1932-S3 saveSettingsTogether sends one PUT and never tries again", async () => {
  onlineManager.setOnline(true);
  const save = Reflect.get(accountSettings, "saveSettingsTogether");
  const changes: SettingChange[] = [
    { key: "ftp", value: 250, at: 7 },
    { key: "riderWeight", value: 70, at: 8 },
  ];
  const run = async (answer: Response) => {
    const calls: { url: string; method: string; body: unknown }[] = [];
    const fetcher: typeof fetch = async (url, init) => {
      calls.push({
        url: String(url),
        method: init?.method ?? "GET",
        body: init?.body,
      });
      return answer;
    };
    const result =
      typeof save === "function"
        ? await save(fetcher, "tok", changes).then(
            (v: unknown) => v,
            (e: unknown) => e,
          )
        : undefined;
    return { calls, result };
  };
  const body = JSON.stringify({ settings: changes });
  const down = await run(new Response(null, { status: 503 }));
  expect(down.calls).toEqual([
    { url: "/api/records-settings", method: "PUT", body },
  ]);
  expect(down.result).toEqual(new Error("Could not save the setting."));
  const bad = await run(
    new Response(JSON.stringify({ error: "Bad Setting." }), { status: 400 }),
  );
  expect(bad.calls).toHaveLength(1);
  expect(bad.result).toEqual(new Error("Bad Setting."));
  const ok = await run(new Response(JSON.stringify({ settings: changes })));
  expect(ok.result).toEqual({ ftp: 250, riderWeight: 70 });
});

function manual() {
  const sent: SettingChange[][] = [];
  const settlers: {
    ok: (v: SettingValues) => void;
    no: (e: Error) => void;
  }[] = [];
  const saver = makeSaver((changes) => {
    sent.push([...changes]);
    return new Promise<SettingValues>((ok, no) => settlers.push({ ok, no }));
  });
  return { sent, settlers, saver };
}
const FAIL = "Could not save the setting.";

it("2042-S1 a change after a failure sends only itself and the failed one stays unsaved", async () => {
  const { sent, settlers, saver } = manual();
  saver?.save([{ key: "ftp", value: 290 }], 1000);
  settlers[0]?.no(new Error(FAIL));
  await settle();
  saver?.save([{ key: "riderWeight", value: 71 }], 2000);
  settlers[1]?.ok({ riderWeight: 71 });
  await settle();
  expect(sent).toEqual([
    [{ key: "ftp", value: 290, at: 1000 }],
    [{ key: "riderWeight", value: 71, at: 2000 }],
  ]);
  expect(saver?.view()).toEqual({
    saving: false,
    failure: FAIL,
    unsaved: [{ key: "ftp", value: 290, at: 1000 }],
  });
});

it("2042-S2 Try again after that sends the failed change", async () => {
  const { sent, settlers, saver } = manual();
  saver?.save([{ key: "ftp", value: 290 }], 1000);
  settlers[0]?.no(new Error(FAIL));
  await settle();
  saver?.save([{ key: "riderWeight", value: 71 }], 2000);
  settlers[1]?.ok({ riderWeight: 71 });
  await settle();
  saver?.retry();
  settlers[2]?.ok({ ftp: 290 });
  await settle();
  expect(sent).toEqual([
    [{ key: "ftp", value: 290, at: 1000 }],
    [{ key: "riderWeight", value: 71, at: 2000 }],
    [{ key: "ftp", value: 290, at: 1000 }],
  ]);
  expect(saver?.view()).toEqual({ saving: false, failure: null, unsaved: [] });
});

it("2042-S3 a new edit of a failed box is sent while the other failed box stays unsaved", async () => {
  const { sent, settlers, saver } = manual();
  saver?.save([{ key: "ftp", value: 290 }], 1000);
  settlers[0]?.no(new Error(FAIL));
  await settle();
  saver?.save([{ key: "riderWeight", value: 71 }], 2000);
  settlers[1]?.no(new Error(FAIL));
  await settle();
  saver?.save([{ key: "ftp", value: 295 }], 3000);
  settlers[2]?.ok({ ftp: 295 });
  await settle();
  expect(sent).toEqual([
    [{ key: "ftp", value: 290, at: 1000 }],
    [{ key: "riderWeight", value: 71, at: 2000 }],
    [{ key: "ftp", value: 295, at: 3000 }],
  ]);
  expect(saver?.view()).toEqual({
    saving: false,
    failure: FAIL,
    unsaved: [{ key: "riderWeight", value: 71, at: 2000 }],
  });
});
