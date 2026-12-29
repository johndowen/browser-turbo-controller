import { QueryClientContext } from "@tanstack/react-query";
import { useContext, useEffect, useState, useSyncExternalStore } from "react";
import { forgetAccountSettings } from "./accountCache.js";
import {
  type AuthClient,
  type AuthUser,
  deleteAccountData,
  loadAuth,
} from "./auth.js";
import { Button, Dialog, PageHeader } from "./components.js";
import { useBack } from "./confirm.js";
import { Icon } from "./icons.js";
import { useInnerPage } from "./innerPage.js";
import {
  getSyncStatuses,
  SYNC_KINDS,
  type SyncKind,
  type SyncStatus,
  subscribeSyncStatus,
  syncNow,
} from "./syncStatus.js";

const KIND_LABEL: Record<SyncKind, string> = {
  settings: "Settings",
  workouts: "Workouts",
  plans: "Plans",
  rides: "Rides",
  imported: "Outdoor Rides",
};

const statusText = (s: SyncStatus): string => {
  if (s.phase === "syncing") return "Syncing…";
  if (s.phase === "failed") return "Failed";
  if (s.phase === "synced" && s.lastSyncedAt !== null)
    return `Synced ${new Date(s.lastSyncedAt).toLocaleString()}`;
  return "Not synced yet";
};

export function SyncPanel() {
  const statuses = useSyncExternalStore(
    subscribeSyncStatus,
    getSyncStatuses,
    getSyncStatuses,
  );
  const syncing = SYNC_KINDS.some((k) => statuses[k].phase === "syncing");
  return (
    <section aria-label="Your data on this device" className="sync-status">
      <h3>Your data on this device</h3>
      <ul className="sync-status__list">
        {SYNC_KINDS.map((kind) => (
          <li key={kind} className="sync-status__row">
            <strong>{KIND_LABEL[kind]}</strong>
            <span role="status">{statusText(statuses[kind])}</span>
            {statuses[kind].error ? (
              <span className="sync-status__error">{statuses[kind].error}</span>
            ) : null}
          </li>
        ))}
      </ul>
      <div className="form-actions">
        <Button disabled={syncing} onClick={syncNow}>
          Sync now
        </Button>
      </div>
    </section>
  );
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

type Loaded =
  | { state: "loading" }
  | { state: "unavailable" }
  | { state: "ready"; auth: AuthClient };

export function AccountScreen({
  onBack,
  onSignedIn,
  load = loadAuth,
  fetcher = fetch,
}: {
  onBack: () => void;
  onSignedIn?: (() => void) | undefined;
  load?: () => Promise<AuthClient>;
  fetcher?: typeof fetch;
}) {
  useBack(onBack);
  useInnerPage(onBack);
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  const loading = loaded.state === "loading";
  useEffect(() => {
    if (!loading) return;
    let live = true;
    load().then(
      (auth) => live && setLoaded({ state: "ready", auth }),
      () => live && setLoaded({ state: "unavailable" }),
    );
    return () => {
      live = false;
    };
  }, [load, loading]);
  return (
    <section aria-label="Account" className="settings">
      <PageHeader
        title="Account"
        className="settings__title"
        leading={
          <Button onClick={onBack}>
            <Icon name="back" /> Back
          </Button>
        }
      />
      <div className="settings__column">
        <p className="muted">
          Your Rides stay in your account and this browser, never shared.
        </p>
        {loaded.state === "loading" ? <p role="status">Loading…</p> : null}
        {loaded.state === "unavailable" ? (
          <>
            <p role="alert">
              The sign-in service cannot be reached right now. Riding is not
              affected.
            </p>
            <div className="form-actions">
              <Button onClick={() => setLoaded({ state: "loading" })}>
                Try again
              </Button>
            </div>
          </>
        ) : null}
        {loaded.state === "ready" ? (
          <AccountBody
            auth={loaded.auth}
            fetcher={fetcher}
            onSignedIn={onSignedIn}
          />
        ) : null}
      </div>
    </section>
  );
}

export function SignInOptions({
  auth,
  onSignedIn,
}: {
  auth: AuthClient;
  onSignedIn?: (() => void) | undefined;
}) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(
    () => auth.notice?.() ?? null,
  );
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="form-actions">
        <Button
          variant="primary"
          disabled={busy}
          onClick={() => void run(() => auth.signInWithGoogle())}
        >
          Sign in with Google
        </Button>
      </div>
      {sent ? (
        <form
          className="form-stack"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await auth.verifyEmailCode(code.trim());
              onSignedIn?.();
            });
          }}
        >
          <div className="field">
            <label className="field__label">
              Code from your email
              <span className="field__control">
                <input
                  className="input--wide"
                  value={code}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  onChange={(e) => setCode(e.target.value)}
                />
              </span>
            </label>
          </div>
          <Button type="submit" disabled={busy || code.trim() === ""}>
            Sign in
          </Button>
        </form>
      ) : (
        <form
          className="form-stack"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await auth.sendEmailCode(email.trim());
              setSent(true);
            });
          }}
        >
          <div className="field">
            <label className="field__label">
              Email address
              <span className="field__control">
                <input
                  className="input--wide"
                  type="email"
                  value={email}
                  autoComplete="email"
                  onChange={(e) => setEmail(e.target.value)}
                />
              </span>
            </label>
          </div>
          <Button type="submit" disabled={busy || email.trim() === ""}>
            Email me a code
          </Button>
        </form>
      )}
      {error ? <p role="alert">{error}</p> : null}
    </>
  );
}

function AccountBody({
  auth,
  fetcher,
  onSignedIn,
}: {
  auth: AuthClient;
  fetcher: typeof fetch;
  onSignedIn?: (() => void) | undefined;
}) {
  const [user, setUser] = useState<AuthUser | null>(() => auth.user());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const queryClient = useContext(QueryClientContext);
  const forget = async () => {
    if (queryClient) await forgetAccountSettings(queryClient);
  };
  const [deleted, setDeleted] = useState(false);
  useBack(() => setConfirming(false), confirming);
  const run = async (action: () => Promise<void>): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  if (user) {
    return (
      <>
        <p>
          Signed in as <strong>{user.email ?? user.name ?? "you"}</strong>.
        </p>
        <div className="form-actions">
          <Button
            variant="primary"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await auth.signOut();
                await forget();
                setUser(null);
              })
            }
          >
            Sign out
          </Button>
          <Button disabled={busy} onClick={() => setConfirming(true)}>
            Delete my account and data
          </Button>
        </div>
        <SyncPanel />
        {error && !confirming ? <p role="alert">{error}</p> : null}
        {confirming ? (
          <Dialog
            label="Delete my account and data"
            onBackdropClick={() => setConfirming(false)}
          >
            <h3>Delete my account and data?</h3>
            <p>
              This removes your account and all your cloud data. It cannot be
              undone.
            </p>
            <p className="muted">Data on this device stays.</p>
            {busy ? <p role="status">Deleting…</p> : null}
            {error ? <p role="alert">{error}</p> : null}
            <div className="form-actions">
              <Button
                variant="primary"
                autoFocus
                disabled={busy}
                onClick={() => setConfirming(false)}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await deleteAccountData(auth, fetcher);
                    setDeleted(true);
                    try {
                      await auth.signOut();
                    } catch {}
                    await forget();
                    setUser(null);
                  }).then((ok) => ok && setConfirming(false))
                }
              >
                Delete everything
              </Button>
            </div>
          </Dialog>
        ) : null}
      </>
    );
  }
  return (
    <>
      {deleted ? (
        <p role="status">
          Your account and cloud data are deleted. Data on this device is
          untouched.
        </p>
      ) : null}
      <SignInOptions
        auth={auth}
        onSignedIn={() => {
          setUser(auth.user());
          onSignedIn?.();
        }}
      />
    </>
  );
}
