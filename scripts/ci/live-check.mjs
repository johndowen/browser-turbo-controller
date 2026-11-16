export const TEST_CODE = "424242";
export const WRONG_CODE = "000000";
export const GOOGLE_LINE =
  "Google sign-in was not covered: Clerk test mode cannot use it. It stays a human ticket.";

export function uniqueTestEmail(runId, now = Date.now()) {
  const tag = String(runId ?? "local").replace(/[^a-z0-9]/gi, "");
  return `live-${tag}-${now}+clerk_test@example.com`;
}

export function summarise(steps, cleanup) {
  const failed = steps.find((s) => !s.ok);
  const lines = steps.map(
    (s) =>
      `- ${s.ok ? "passed" : "FAILED"}: ${s.name}${s.ok ? "" : ` (Clerk returned: ${s.detail || "nothing visible"})`}`,
  );
  const head = failed
    ? `Live Clerk check FAILED at step "${failed.name}".`
    : "Live Clerk check passed.";
  return [head, ...lines, cleanup, GOOGLE_LINE].join("\n");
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
