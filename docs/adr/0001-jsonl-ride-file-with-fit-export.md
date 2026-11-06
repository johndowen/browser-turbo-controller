# Ride File is an append-only JSONL log; FIT is an export

The Ride File is written as an append-only JSONL log, one complete line per sample or Lap, so a crash never loses or corrupts the Ride and it can be Resumed. FIT cannot be appended to safely because its header holds the data size and a CRC, so a FIT file is generated from the log on finish or export. This keeps interoperability with Strava, intervals.icu and GoldenCheetah without making FIT the live format.

## Considered Options

- Write FIT directly: rejected, not crash-safe.
- TCX, GPX, CSV: rejected as export formats; weak for power, laps or indoor rides.
