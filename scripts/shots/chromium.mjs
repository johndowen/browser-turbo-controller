import { existsSync } from "node:fs";

const INSTALLED_CHROME = "/usr/bin/google-chrome";

export function chromiumPath(playwrightPath, exists = existsSync) {
  if (exists(playwrightPath)) return undefined;
  if (exists(INSTALLED_CHROME)) return INSTALLED_CHROME;
  throw new Error(
    `No Chromium: neither Playwright's Chromium at ${playwrightPath} nor ${INSTALLED_CHROME} exists.`,
  );
}
