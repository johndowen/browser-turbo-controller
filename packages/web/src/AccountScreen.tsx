import { useEffect, useState } from "react";
import {
  type AuthClient,
  type AuthUser,
  fetchWhoAmI,
  loadAuth,
  type WhoAmI,
} from "./auth.js";
import { Button, PageHeader } from "./components.js";
import { useBack } from "./confirm.js";
import { Icon } from "./icons.js";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

type Loaded =
  | { state: "loading" }
  | { state: "unavailable" }
  | { state: "ready"; auth: AuthClient };

export function AccountScreen({
  onBack,
  load = loadAuth,
  fetcher = fetch,
}: {
  onBack: () => void;
  load?: () => Promise<AuthClient>;
  fetcher?: typeof fetch;
}) {
  useBack(onBack);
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
          Signing in is optional. Riding never needs it, or a network.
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
          <AccountBody auth={loaded.auth} fetcher={fetcher} />
        ) : null}
      </div>
    </section>
  );
}

function AccountBody({
  auth,
  fetcher,
}: {
  auth: AuthClient;
  fetcher: typeof fetch;
}) {
  const [user, setUser] = useState<AuthUser | null>(() => auth.user());
  const [who, setWho] = useState<WhoAmI | null>(null);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const signedIn = user !== null;
  useEffect(() => {
    if (!signedIn) {
      setWho(null);
      return;
    }
    let live = true;
    void fetchWhoAmI(auth, fetcher).then((w) => live && setWho(w));
    return () => {
      live = false;
    };
  }, [auth, fetcher, signedIn]);
  const run = async (action: () => Promise<void>) => {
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
  if (user) {
    return (
      <>
        <p>
          Signed in as <strong>{user.email ?? user.name ?? "you"}</strong>.
        </p>
        <p className="muted">
          {who
            ? "The server recognises your sign-in."
            : "The server could not be reached; your sign-in is kept."}
        </p>
        <div className="form-actions">
          <Button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await auth.signOut();
                setUser(null);
                setSent(false);
                setCode("");
              })
            }
          >
            Sign out
          </Button>
        </div>
        {error ? <p role="alert">{error}</p> : null}
      </>
    );
  }
  return (
    <>
      <div className="form-actions">
        <Button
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
              setUser(auth.user());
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
