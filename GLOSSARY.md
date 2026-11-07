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
One timed segment of a Workout with a single power target, such as `20s 150%`. A Step may instead be a Ramp.
_Avoid_: Block, segment, interval (an interval is what Analysis reports)

**Ramp**:
A Step whose target changes linearly from a starting to an ending power over its duration, such as `10m ramp 30-80%`.
_Avoid_: Gradient, slope

**Zone**:
One of seven power bands (Coggan model) defined as a percentage of the Rider's FTP, each with a fixed colour used in both the Workout editor and Analysis.
_Avoid_: Level, band

**Load**:
A TSS-style training stress score, IF² × hours × 100 where IF is Normalized power ÷ FTP. Estimated from a Workout's planned targets and calculated from a Ride's recorded power for Analysis.
_Avoid_: TSS, stress, effort

**FTP**:
The Rider's functional threshold power in watts, stored in the Rider's profile and used to resolve percent-of-FTP Workout steps into watt targets. Each Ride File records the FTP and resolved targets in effect.
_Avoid_: Threshold, max power

**Workout Library**:
The Rider's stored collection of Workouts.
_Avoid_: Catalogue, collection

**Ride**:
One attempt by a Rider to perform a Workout on a Turbo, during which power and heart rate are recorded.
_Avoid_: Session, activity

**Ride File**:
The persisted record of a Ride, written continuously so it survives a crash. It holds timestamped power, heart-rate, cadence, Virtual Speed and distance samples plus Lap markers that mirror the Workout's structure, comparable to files produced by GoldenCheetah.
_Avoid_: Log, save

**Lap**:
A marker in the Ride File for one interval of the Workout, so the saved Ride mirrors the Workout while carrying the actual recorded data.
_Avoid_: Interval marker, split

**Intensity Adjustment**:
A Rider-applied percentage change to all remaining Workout targets during a Ride, made in 1% increments, limited to ±25% in total, and logged in the Ride File.
_Avoid_: Nudge, bump, override

**Resume**:
Continuing an interrupted Ride from its surviving Ride File. The Ride is one Ride and one Ride File, and it comes back Paused.
_Avoid_: Restore, recover

**Paused**:
The state in which the Workout clock is stopped and no resistance is applied to the Turbo. A Resumed Ride starts Paused, and the Workout only continues when the Rider chooses to, so a crash mid-interval never restarts at high resistance.
_Avoid_: Stopped, idle

**Analysis**:
The post-Ride review of a Ride File showing metrics such as intervals, in the style of intervals.icu.
_Avoid_: Report, stats

**Virtual Speed**:
The speed shown and recorded for a Ride, calculated each second from the Rider's power, weight and fixed bike and drag assumptions on a flat road, because a Turbo has no wheel to measure. Distance is its running total.
_Avoid_: Speed (unqualified), GPS speed

**Calendar**:
The week-by-week view of the Rider's completed Rides, each shown as a card with its duration, distance, power, heart rate and Load, and a total for each week.
_Avoid_: Planner, schedule (it shows what was ridden, not what is planned)

**Upload**:
Sending a finished Ride to an outside service (intervals.icu, or Strava via a downloaded FIT file) so it appears in the Rider's activity history there.
_Avoid_: Sync, share, send

**Remote**:
A handheld input device the Rider uses to move through the screens and select options without a mouse or keyboard, such as an Xbox gamepad. During a Ride it also toggles Paused and applies Intensity Adjustments.
_Avoid_: Controller (that is ambiguous with the Turbo)
