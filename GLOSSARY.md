# Browser Turbo Controller

A browser app where a cyclist builds structured workouts and rides them indoors on a turbo. The app drives the turbo's resistance, records the ride, and analyses it afterwards.

## Language

**Turbo**:
An indoor cycling trainer that a bike attaches to, providing resistance and controllable over Bluetooth.
_Avoid_: Trainer, smart trainer, controller (the app is not the device)

**Rider**:
The cyclist who selects a Workout and rides it on a Turbo.
_Avoid_: User, athlete

**Workout**:
A rider-authored plan that defines the resistance the Turbo should apply over time, written in a line-based text notation (modelled on intervals.icu) of labelled Steps and repeat blocks.
_Avoid_: Session, plan, program

**Step**:
One timed segment of a Workout with a single power target, such as `20s 150%`. A Step may instead be a Ramp or a Heart-rate Step.
_Avoid_: Block, segment, interval (an interval is what Analysis reports)

**Ramp**:
A Step whose target changes linearly from a starting to an ending power over its duration, such as `10m ramp 30-80%`.
_Avoid_: Gradient, slope

**Heart-rate Step**:
A steady Step whose target is a heart-rate band instead of a power, such as `60m Z2 HR`, `60m Z1-Z2 HR`, `40m 82-87% LTHR`, `70m 140bpm` or `70m 135-145bpm`. During the Ride the app aims at a single target heart rate, the middle of the band, and raises and lowers the Turbo's power to hold the Rider there. It begins at a starting power typical of its Heart-rate Zone, which also stands in for it wherever a Workout is measured before it is ridden. It is at least about ten minutes long, because heart rate takes a minute or two to answer a change in power, and it is never a Ramp.
_Avoid_: HR mode, heart-rate ERG, HR lock

**Zone**:
One of seven power bands (Coggan model) defined as a percentage of the Rider's FTP, each with a fixed colour used in both the Workout editor and Analysis. Unqualified, Zone always means a power Zone.
_Avoid_: Level, band, power zone

**Heart-rate Zone**:
One of five fixed heart-rate bands defined as a percentage of the Rider's Threshold Heart Rate (Friel): Z1 below 81%, Z2 81–89%, Z3 90–93%, Z4 94–99%, Z5 100% and above. A Heart-rate Step may target Z1 to Z4, never Z5.
_Avoid_: HR zone, Zone (unqualified, that is power)

**Main Zone**:
The Zone that best describes how hard a Workout is: the highest Zone in which it spends at least 10% of its time. It is how a Workout is filtered by effort and labelled on its card, for the Rider's own Workouts and Starter Workouts alike. A Starter Workout has no separate goal.
_Avoid_: Effort, goal, intensity (that is the Intensity Adjustment), difficulty

**Load**:
A TSS-style training stress score, IF² × hours × 100 where IF is Normalized power ÷ FTP. Estimated from a Workout's planned targets and calculated from a Ride's recorded power for Analysis. For an Outdoor Ride without power it is estimated from heart rate. A later change to FTP or Threshold Heart Rate never changes a Load already calculated.
_Avoid_: TSS, stress, effort

**FTP**:
The Rider's functional threshold power in watts, stored in the Rider's profile and used to resolve percent-of-FTP Workout steps into watt targets. Each Ride File records the FTP and resolved targets in effect.
_Avoid_: Threshold, max power

**Workout Library**:
The Rider's stored collection of Workouts.
_Avoid_: Catalogue, collection

**Starter Workout**:
A read-only Workout that ships with the app, grouped by Zone and length, for a Rider to ride as it is or save a copy of into their Workout Library. A saved copy is an ordinary Workout.
_Avoid_: Preset, sample, built-in Workout, template (template is for Workouts a Rider saves)

**Ride**:
Anything the Rider rode that counts towards their training: an Indoor Ride or an Outdoor Ride. Every Ride has a Load and appears on the Calendar.
_Avoid_: Session, activity

**Indoor Ride**:
One attempt by a Rider to perform a Workout on a Turbo in this app, during which power and heart rate are recorded in a Ride File.
_Avoid_: Session, workout (that is the plan)

**Outdoor Ride**:
A Ride the Rider did elsewhere, such as on the road, brought in from intervals.icu or a FIT file. It has no Workout, Turbo, Ride File or Laps, and it may or may not have power data. Its Load comes from power when present, otherwise from heart rate against the Rider's Threshold Heart Rate.
_Avoid_: Imported Ride, activity

**Ride File**:
The persisted record of an Indoor Ride, written continuously so it survives a crash. It holds timestamped power, heart-rate, cadence, Virtual Speed and distance samples plus Lap markers that mirror the Workout's structure, comparable to files produced by GoldenCheetah.
_Avoid_: Log, save

**Lap**:
A marker in the Ride File for one interval of the Workout, so the saved Ride mirrors the Workout while carrying the actual recorded data.
_Avoid_: Interval marker, split

**Intensity Adjustment**:
A Rider-applied percentage change to all remaining power targets during a Ride, made in 1% increments, limited to ±25% in total, and logged in the Ride File. It never changes a Heart-rate Step.
_Avoid_: Nudge, bump, override

**Heart-rate Adjustment**:
A Rider-applied change to the target heart rate of the current Heart-rate Step during a Ride, made in 1 bpm increments, limited to 90 bpm at the lowest and 1 bpm below the Threshold Heart Rate at the highest (180 bpm with no Threshold Heart Rate), and logged in the Ride File. It may take the target outside the Step's Heart-rate Zone, and it ends with that Step: the next Heart-rate Step starts at its own target.
_Avoid_: Intensity Adjustment (that is power), HR nudge

**Resume**:
Continuing an interrupted Indoor Ride from its surviving Ride File. The Ride is one Ride and one Ride File, and it comes back Paused.
_Avoid_: Restore, recover

**Paused**:
The state in which the Workout clock is stopped and no resistance is applied to the Turbo. A Resumed Ride starts Paused, and the Workout only continues when the Rider chooses to, so a crash mid-interval never restarts at high resistance.
_Avoid_: Stopped, idle

**Remote**:
A phone or tablet paired to an Indoor Ride running on another device, which still drives the Turbo. From the bike it can Pause and Resume, apply an Intensity Adjustment or Heart-rate Adjustment, Skip a Step, mark a Lap, and change the Soundtrack's volume, mute or Next song, and it shows the live power against its Target (or, during a Heart-rate Step, heart rate against its target heart rate), heart rate and cadence, whether the Ride is Paused, the Intensity Adjustment, and the current Step with its time left. It is not a second Ride screen: no dial, Lap table, Workout profile or summary. It cannot Finish or Discard a Ride, and the Ride never depends on it. A Rider pairs it once by scanning a QR code, needs no sign-in, and it is remembered by that browser until they Forget it; a browser has at most one.
_Avoid_: Companion app, controller, second screen, mirror

**Analysis**:
The post-Ride review of a Ride File showing metrics such as intervals, in the style of intervals.icu.
_Avoid_: Report, stats

**Virtual Speed**:
The speed shown and recorded for a Ride, calculated each second from the Rider's power, weight and fixed bike and drag assumptions on a flat road, because a Turbo has no wheel to measure. Distance is its running total.
_Avoid_: Speed (unqualified), GPS speed

**Calendar**:
The week-by-week view of the Rider's completed Rides and Planned Workouts, each shown as a card with its duration and Load (and, for a Ride, distance, power and heart rate), and a total for each week. Each week also shows the Rider's projected Fitness, Fatigue and Form at its end, assuming the Planned Workouts are achieved.
_Avoid_: Planner (the Calendar is a view, not a separate tool)

**Planned Workout**:
A Workout the Rider has put on a date in the Calendar, to be ridden later. It keeps a copy of the Workout's name and text taken when it was planned, so later edits to the Library Workout do not change it, and it has an estimated Load. There is at most one per day. Once the Rider has ridden that day, the Calendar shows the Ride in its place with the percentage of the planned Load achieved; the Workout ridden need not match the one planned.
_Avoid_: Scheduled Workout, session, booking

**Upload**:
Sending a finished Ride to an outside service (intervals.icu) so it appears in the Rider's activity history there. Upload is one-way: the app never pulls Rides or other data back from that service.
_Avoid_: share, send

**Sync**:
For a signed-in Rider, bringing the Rides and imported Rides held in the Account up to date on this device, started by the Sync button on the Calendar. It is separate from Upload to an outside service.

**Import**:
Bringing an Outdoor Ride into the app from a FIT file or from intervals.icu. Import is add-only and the opposite direction to Upload.
_Avoid_: Download, sync (for files), pull

**Pattern**:
A template that generates the Steps of a Workout from a few numbers (repeats, effort time, effort power). Once generated it is an ordinary Workout.
_Avoid_: Preset, template (template is for Workouts a Rider saves)

**Visual mode** / **Text mode**:
The two ways to edit a Workout in the builder. Visual mode edits Steps as blocks and on the preview graph; Text mode edits the notation directly. Both edit the same Workout.
_Avoid_: Simple/advanced mode, YAML, code

**Known device**:
A Turbo, heart-rate strap or power meter the Rider has paired before, which this browser remembers until they Forget it. The app connects to Known devices automatically.
_Avoid_: Saved device, favourite

**Fitness**:
A long-term measure of the Rider's accumulated training, built from their daily Load over roughly the last six weeks. It rises slowly with consistent riding and falls slowly with rest.
_Avoid_: CTL, chronic training load

**Fatigue**:
A short-term measure of recent training, built from daily Load over roughly the last week. It rises and falls much faster than Fitness.
_Avoid_: ATL, acute training load

**Form**:
How fresh the Rider is: Fitness minus Fatigue. Negative while heavily loaded, positive when rested.
_Avoid_: TSB, training stress balance, freshness

**Threshold Heart Rate**:
The highest heart rate, in beats per minute, the Rider can hold for about an hour, stored in their profile. It stands in for FTP when estimating the Load of an Outdoor Ride that has no power, and it defines the Heart-rate Zones. The notation writes it `LTHR`, as intervals.icu does.
_Avoid_: LTHR, max heart rate (a different number)

**Profile**:
The Rider's own numbers: FTP, weight, Threshold Heart Rate, and the starting Fitness and Fatigue they entered with the date they apply to. A signed-in Rider finds it on every browser; a signed-out Rider keeps it in this browser.
_Avoid_: user, preferences

**Account**:
The Rider's optional sign-in (Google or an emailed code), shown on the Account screen reached from Settings. Signing in is never needed to ride, and the app works signed out exactly as before. It is separate from the Profile, which holds the Rider's numbers.
_Avoid_: login, user

**Settings**:
The screen where the Rider manages their Profile, their integrations with outside services, and their data (back up, restore, delete). A first-run setup flow asks for the Profile numbers the first time the app opens.
_Avoid_: Preferences, options, configuration

**Genre**:
The one music style the Rider picks in PreRide for a Ride, or Off for no music. It applies to the whole Ride.
_Avoid_: Style, mood

**Energy Tier**:
One of four music intensity bands, each covering one or more Zones: Easy (Zones 1–2), Steady (Zone 3), Hard (Zones 4–5) and All-out (Zones 6–7). The music follows the Energy Tier of the Workout at each moment, and a tier change shorter than about a minute is absorbed into its neighbour. An Intensity Adjustment never changes it.
_Avoid_: Music zone, music level

**Music Service**:
The music streaming account the Rider connects to hear a Soundtrack: Spotify or Apple Music. A Rider has at most one connected at a time.
_Avoid_: Provider, streaming app, music app

**Music Source**:
The tracks assigned to a Genre and Energy Tier that the Soundtrack draws from: the app's suggested tracks, or a playlist the Rider chooses. The app ships one for every Genre and Energy Tier, and the Rider can replace any of them with their own.
_Avoid_: Playlist (a Music Source is raw material, not what plays)

**Soundtrack**:
The timeline of tracks built for an Indoor Ride from its Workout, Genre and Energy Tiers, keyed to the Workout clock and built when the Rider leaves PreRide. Skipping a Step rebuilds the rest of it from the new position, and Pause stops it with the clock. The tracks that actually played are recorded in the Ride File. Music is optional: a Ride never waits on or fails because of its Soundtrack.
_Avoid_: Playlist, mix, queue
