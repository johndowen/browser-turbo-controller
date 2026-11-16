export const TEST_CODE = "424242";
export const WRONG_CODE = "000000";
export const GOOGLE_LINE =
  "Google sign-in was not covered: Clerk test mode cannot use it. It stays a human ticket.";

export function uniqueTestEmail(runId, now = Date.now()) {
  const tag = String(runId ?? "local").replace(/[^a-z0-9]/gi, "");
  return `live-${tag}-${now}+clerk_test@example.com`;
}

export const STEP_LIMIT_MS = 30_000;
export const RUN_LIMIT_MS = 180_000;
export const EVIDENCE_DIR = "live/evidence";

export function describeStopped(page) {
  const bits = [];
  if (page.screen) bits.push(`screen: ${page.screen}`);
  if (page.alert) bits.push(`alert: ${page.alert}`);
  if (page.lastClerk) bits.push(`last Clerk response: ${page.lastClerk}`);
  return bits.join("; ");
}

export function summarise(steps, cleanup, running = null) {
  const all = running
    ? [
        ...steps,
        {
          name: running.name,
          ok: false,
          detail: running.detail || "the step never completed (timed out)",
        },
      ]
    : steps;
  const failed = all.find((s) => !s.ok);
  const lines = all.map(
    (s) =>
      `- ${s.ok ? "passed" : "FAILED"}: ${s.name}${s.ok ? (s.detail ? ` (${s.detail})` : "") : ` (stopped: ${s.detail || "nothing visible"})`}`,
  );
  let head;
  if (failed) head = `Live Clerk check FAILED at step "${failed.name}".`;
  else if (all.length === 0)
    head =
      "Live Clerk check FAILED: it recorded no steps, so nothing was proven.";
  else head = "Live Clerk check passed.";
  return [head, ...lines, cleanup, GOOGLE_LINE].join("\n");
}

export function setupNote(needed) {
  return needed
    ? "first-run setup was needed on the live site and was completed"
    : "first-run setup was not needed on the live site";
}

export function cleanupNote(secret, deleted) {
  if (!secret)
    return "Test user left in place: no Clerk secret key is configured.";
  return deleted ? "Test user deleted." : "Test user could not be deleted.";
}

export async function deleteTestUser(email, secret, fetcher = fetch) {
  if (!secret) return false;
  const headers = { Authorization: `Bearer ${secret}` };
  const found = await fetcher(
    `https://api.clerk.com/v1/users?email_address=${encodeURIComponent(email)}`,
    { headers },
  );
  if (!found.ok) return false;
  const users = await found.json();
  if (!Array.isArray(users) || users.length === 0) return false;
  const gone = await Promise.all(
    users.map((u) =>
      fetcher(`https://api.clerk.com/v1/users/${u.id}`, {
        method: "DELETE",
        headers,
      }),
    ),
  );
  return gone.every((r) => r.ok);
}

const NOT_A_PRODUCT_RESULT = "This is not a product result.";

export async function getTestingToken(secret, fetcher = fetch) {
  if (!secret)
    throw new Error(
      `Live Clerk check could not start: a Clerk testing token needs CLERK_SECRET_KEY, and it is not set. ${NOT_A_PRODUCT_RESULT}`,
    );
  if (!secret.startsWith("sk_test_"))
    throw new Error(
      `Live Clerk check refused CLERK_SECRET_KEY: only a development key (starting sk_test_) may be used. ${NOT_A_PRODUCT_RESULT}`,
    );
  const res = await fetcher("https://api.clerk.com/v1/testing_tokens", {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}` },
  });
  if (!res.ok)
    throw new Error(
      `Clerk refused to issue a testing token (HTTP ${res.status}). ${NOT_A_PRODUCT_RESULT}`,
    );
  const body = await res.json();
  if (!body?.token)
    throw new Error(
      `Clerk's testing token response had no token. ${NOT_A_PRODUCT_RESULT}`,
    );
  return body.token;
}

export function withTestingToken(url, token) {
  const u = new URL(url);
  u.searchParams.set("__clerk_testing_token", token);
  return u.toString();
}

export function describeSignUp(info) {
  if (!info?.status) return "";
  const challenged = /protect[._]\w*challenged|challenged/i.test(
    info.lastBody ?? "",
  );
  return `sign-up status: ${info.status}${challenged ? " (a bot-protection challenge)" : ""}`;
}
