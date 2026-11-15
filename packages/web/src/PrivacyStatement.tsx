export function PrivacyStatement() {
  return (
    <div className="privacy-statement">
      <p>
        Without an account, everything stays on this device and nothing is sent
        anywhere. If you sign in, the following is also kept in the cloud so it
        follows you to other browsers.
      </p>
      <h4>What is stored</h4>
      <ul>
        <li>Your email address or Google name, held by the sign-in service.</li>
        <li>
          Your profile and preferences, Genre and Music Sources, and your
          Spotify, Apple Music and intervals.icu connections. Connection tokens
          are encrypted.
        </li>
        <li>Your own Workouts, planned Workouts and calendar.</li>
        <li>Your finished Rides, with their Ride Files.</li>
      </ul>
      <p className="muted">
        The theme, the ride-controls dock and paired devices stay on each
        browser.
      </p>
      <h4>Who can see it</h4>
      <ul>
        <li>
          The sign-in service, the database host and the file host, who store it
          for us.
        </li>
        <li>
          The Owner, only to fix a fault you report. Nothing is sold or shared.
        </li>
      </ul>
      <h4>How long it is kept</h4>
      <ul>
        <li>Until you delete it, or delete your account.</li>
        <li>
          A Workout or plan you delete leaves a marker for 30 days, so other
          browsers can follow, then the marker is purged.
        </li>
        <li>
          The hosts' own backups age out on their own schedule after a deletion.
        </li>
      </ul>
      <p>
        Account has a “Delete my account and data” action that removes all of
        this at once. Data on this device stays.
      </p>
    </div>
  );
}
