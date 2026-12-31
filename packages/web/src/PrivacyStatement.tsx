export function PrivacyStatement() {
  return (
    <div className="privacy-statement">
      <p>
        Your Rides and settings are kept in your account and in this browser.
        They are shared with no other site except intervals.icu, and only when
        you connect it. The following is kept in your account.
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
        <li>
          The names of the AI tools that read your account, and when each last
          did.
        </li>
        <li>
          With “Let AI tools add Workouts and plans” on in Settings, the
          Workouts and planned days your AI tools add, which tool added each,
          and that tool’s name at the time.
        </li>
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
