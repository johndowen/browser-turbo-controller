export function PrivacyStatement() {
  return (
    <div className="privacy-statement">
      <p>
        Without an account, everything stays on this device. If you sign in, the
        following is also kept in the cloud.
      </p>
      <h4>What is stored</h4>
      <ul>
        <li>Your email address or Google name, held by the sign-in service.</li>
        <li>
          Your profile, preferences and music and intervals.icu connections
          (tokens encrypted).
        </li>
        <li>Your own Workouts, planned Workouts and calendar.</li>
        <li>Your finished Rides, with their Ride Files.</li>
      </ul>
      <h4>Who can see it</h4>
      <ul>
        <li>The sign-in service, database host and file host.</li>
        <li>
          The Owner, only to fix a fault you report. Nothing is sold or shared.
        </li>
      </ul>
      <h4>How long it is kept</h4>
      <ul>
        <li>Until you delete it, or delete your account.</li>
        <li>
          A deleted Workout or plan leaves a marker for 30 days, then it is
          purged.
        </li>
        <li>Host backups age out on their own schedule.</li>
      </ul>
      <p>“Delete my account and data” in Account removes all of this.</p>
    </div>
  );
}
