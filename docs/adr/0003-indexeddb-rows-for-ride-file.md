# Ride File is stored as IndexedDB rows, one per JSONL line

The Ride File is logically an append-only JSONL log (ADR 0001), but in the browser each line is stored as its own IndexedDB record keyed by Ride and sequence number, and the lines are joined back into JSONL on export. Appending a record is a committed transaction, so a crash loses at most the in-flight line. The alternative, OPFS, only commits a file written from the main thread when it is closed, so a crash could lose the whole Ride; making OPFS crash-safe needs a Web Worker with a synchronous access handle, which is more machinery for no benefit at roughly 7,000 samples per Ride.

## Considered Options

- OPFS file with a synchronous access handle in a worker: rejected as unnecessary complexity.
- OPFS written from the main thread: rejected, not crash-safe.

Amended by [ADR 0013](0013-cloud-database-replica-with-offline-first-riding.md): this local store stays the source for riding. A cloud database now replicates finished Rides and other Rider data after the fact, so a Ride never waits on the network.
