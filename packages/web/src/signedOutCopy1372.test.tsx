import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { PrivacyStatement } from "./PrivacyStatement.js";
import { STORAGE_WARNING_MESSAGE } from "./storageWarning.js";

const BANNED = [
  "optional",
  "Without an account",
  "never needs it",
  "or sign in to keep a copy",
  "Sign in to keep your settings on every device",
  "Not signed in",
];

it("1372-S1 the storage warning and privacy text drop the without-an-account wording", () => {
  const text = `${STORAGE_WARNING_MESSAGE} ${renderToStaticMarkup(<PrivacyStatement />)}`;
  for (const b of BANNED) expect(text).not.toContain(b);
});

it("1372-S2 the privacy statement opens with account and browser, and names intervals.icu as the only other site", () => {
  const html = renderToStaticMarkup(<PrivacyStatement />);
  expect(html).toContain("kept in your account and in this browser");
  expect(html).toContain("except intervals.icu");
  expect(html).toContain("only when you connect it");
  for (const h of ["What is stored", "Who can see it", "How long it is kept"])
    expect(html).toContain(h);
});

it("1393-S3 the storage message and privacy text still carry none of the without-an-account wording", () => {
  const text = `${STORAGE_WARNING_MESSAGE} ${renderToStaticMarkup(<PrivacyStatement />)}`;
  for (const b of BANNED) expect(text).not.toContain(b);
});
