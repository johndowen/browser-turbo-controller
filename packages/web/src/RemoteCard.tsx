import { useEffect, useReducer, useState } from "react";
import { Button, Card, StatusPill } from "./components.js";
import { Icon } from "./icons.js";
import { QrCode } from "./QrCode.js";
import type { RemoteHost } from "./remoteHost.js";
import { pairingLink } from "./remotePairing.js";
import "./remote.css";

export function RemoteCard({ remote }: { remote: RemoteHost }) {
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const [showing, setShowing] = useState(false);
  useEffect(() => remote.subscribe(refresh), [remote]);
  useEffect(() => remote.resume(), [remote]);
  const secret = remote.secret();
  const connected = remote.connected();
  const waiting = remote.waiting() && !connected;
  const gaveUp = remote.gaveUp() && !connected;
  const link = secret ? pairingLink(window.location.href, secret) : null;
  const forget = () => {
    remote.forget();
    setShowing(false);
  };
  let stateLabel = "Remote paired, not connected";
  if (connected) stateLabel = "Remote connected";
  else if (gaveUp) stateLabel = "Couldn't find your phone";
  else if (waiting) stateLabel = "Waiting for your phone to scan the QR";

  return (
    <Card className="devices__kind">
      <span className="devices__tile">
        <Icon name="remote" />
      </span>
      <div className="devices__body">
        <h3>Remote</h3>
        <p className="devices__desc">
          Control your Ride from a phone or tablet on the same Wi-Fi.
        </p>
        {secret ? (
          <StatusPill
            className="devices__state"
            tone={connected ? "ok" : "busy"}
          >
            {stateLabel}
          </StatusPill>
        ) : (
          <StatusPill className="devices__state" tone="idle">
            No Remote paired
          </StatusPill>
        )}
      </div>
      <div className="devices__actions">
        {waiting ? (
          <>
            {gaveUp ? (
              <Button onClick={() => remote.resume()}>Try again</Button>
            ) : null}
            <Button onClick={forget}>Cancel</Button>
          </>
        ) : (
          <>
            <Button
              onClick={() => {
                remote.pair();
                setShowing(true);
              }}
            >
              {secret ? "Pair a different Remote" : "Pair a Remote"}
            </Button>
            {secret ? (
              <Button onClick={() => setShowing((open) => !open)}>
                {showing ? "Hide QR" : "Show QR"}
              </Button>
            ) : null}
            {secret ? <Button onClick={forget}>Forget Remote</Button> : null}
          </>
        )}
      </div>
      {link && (showing || waiting) ? (
        <div className="remote-pairing">
          <QrCode text={link} label="Pairing QR that opens the Remote" />
          <p>Scan this with your phone, or open this link on it:</p>
          <a className="remote-pairing__link" href={link}>
            {link}
          </a>
        </div>
      ) : null}
    </Card>
  );
}
