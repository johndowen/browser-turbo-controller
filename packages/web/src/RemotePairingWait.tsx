import { Button } from "./components.js";
import type { RemoteHost } from "./remoteHost.js";

export function RemotePairingWait({ remote }: { remote: RemoteHost }) {
  const gaveUp =
    remote.waiting() && !remote.connected() && remote.gaveUp?.() === true;
  if (gaveUp) {
    return (
      <>
        <p>Couldn't find your phone</p>
        <Button onClick={() => remote.resume()}>Try again</Button>
      </>
    );
  }
  return (
    <p>
      {remote.waiting()
        ? "Waiting for your phone to scan the QR"
        : "Scan this with your phone, or open this link on it:"}
    </p>
  );
}
