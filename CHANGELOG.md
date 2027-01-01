# Changelog

All notable changes to `soroban-events` are documented here.

## [3.4.0] - 2027-01-01

### Added
- CAP-84 muxed contract address (`W...`) support in `decodeSep41Event()` and `normalizeAssetEvent()`, surfacing `toMuxedId` and `toMuxedAddress` for both `C...` + `to_muxed_id` SAC map payloads and direct `W...` topic addresses, with SDK 17.5 XDR fixture tests (#40).

## [3.3.2] - 2026-12-29

### Fixed
- Webhook Map loss, CheckpointManager double-wrap, Prometheus zeroes
- EventEngine retry silent loss, Postgres docs checkpoint example
- Bounded backfill buffering, TypeScript declarations match runtime
- Postgres/Redis live integration CI, sample support report
- Docker image published to GHCR

## [3.3.1] - 2026-12-29

### Added
- Loss test harness with real adapter, CI workflow, verify CLI, Postgres example
- Mainnet proof doc: kill/resume and verify, 0 missing in tested ranges

### Fixed
- Connection reset (`fetch failed`) now retried, getLatestLedger retry
- Stack overflow on large event pages, events after endLedger leaking into windowed fetch
- Docker image unchanged. Honest README claims, checkpoint file mode 0600, webhook HMAC timestamp

## [3.3.0] - 2026-12-28

### Added
- watch CLI, archival queryEvents, Postgres/Redis/Mongo stores
- Webhook sink, filter sharding, typed events, browser entry, CJS
- Normalize asset events, smart resume, plugins, Prometheus helper
- Slim README, live-verify CI, benchmarks, Docker GHCR image

### Fixed
- Failover blocked by circuit breaker, backfill ordering/cancellation
- ReorgMonitor leak, stream memory, README expired examples, SQLite WAL

## [3.2.0] - 2026-12-28

### Added

- `decodeSep41Event()` preset decoder for SEP-41 token events (`transfer`, `mint`, `burn`, `clawback`, `approve`), returning typed objects with bigint-string amounts and optional muxed destination IDs; includes README example and deterministic fixtures.
- `doctor()` gap detection (checkpoint vs RPC retention, lag, missed-ledger range) and CLI `doctor` command.

### Fixed

- TypeScript declarations corrected against runtime (handoff, dead-letter, exporter, recovery/monitor constructors, filter options); ledger-history RPC requests now share the event-retrieval retry/failover/circuit-breaker policy.


- File checkpoint saves are serialized per key (concurrent writers cannot move a checkpoint backwards); handoff/backfill deduplication memory is bounded; CLI backfill/replay export incrementally instead of collecting all events in memory.


- Event stores no longer destroy decoded ScVal Map/BigInt/byte values (lossless codec); `createEventQuery` no longer truncates at the SQLite 1,000 default limit; example boundary/abort wording corrected.


- Dockerfile (Node Alpine base, non-root user) for the `soroban-events` CLI, a GitHub Actions workflow that publishes the image to GHCR on release tags, and README Docker usage (status/health/backfill with `--rpc` and a volume for checkpoints/output).
- README delivery-semantics section (at-least-once, no exactly-once side-effect guarantee), explicit SQLite Node 22.13+ requirement, commercial-support section with defined scope and maintainer contact, and a Limitations section.

### Changed

- README now describes ledger divergence across RPC endpoints instead of "reorgs": Stellar finality is deterministic, and the consistency/recovery primitives guard against endpoint lag and checkpoint/history mismatch. Exported API names are unchanged.


- `decodeEvent(null/undefined)` returns null instead of throwing; SQLite store ordering now matches memory store for missing tx/op indexes (nulls last); README notes SQLite needs Node 22.13+.
- ReorgMonitor bare-array history (#23); engines accept raw store or CheckpointManager with correct handoff save order (#24); reorg invalidation batches beyond 1000 events (#25).
- README examples: filter uses `topic`, store uses `list()`, exports `await`, query destructures result.
- `stream()`/`consume()` no longer busy-loop over empty ledgers: a fully scanned window advances the cursor and checkpoint past empty ledgers, polling sleeps between checks, and sleep now honours the abort signal promptly (#22).

- File checkpoint loads report the resolved path and cause for corrupt JSON or
  invalid fields, and reject checkpoints whose stored key does not match the
  requested key.
- `getLedgerHistory` sent its page size as a top-level `limit`, which
  the RPC ignores for `getLedgers` (verified live: the default page
  size applied). It now sends `pagination: { limit, cursor }`.
- README no longer claims v3.1.0 is on npm before it is published;
  example and code-of-conduct wording corrected.

## [3.1.0] - 2026-12-25

### Added

- `examples/` folder: basic streamer, checkpoint-resume consumer and CLI
  walkthrough, with deterministic smoke tests (imports resolve, syntax
  checks, documented in `examples/README.md`).
- README badges (CI, npm version/downloads, license) and a roadmap.
- `SECURITY.md` and `CODE_OF_CONDUCT.md`.
- `repository`, `homepage`, `bugs` and `author` metadata in `package.json`,
  so npm links back to the GitHub repository and issue tracker.

### Fixed

- README backfill example imported a non-existent `backfill` export; it now
  uses `BackfillEngine`. A regression test asserts every README import from
  `soroban-events` resolves to a real export.
- Event pagination sent `limit`/`cursor` in a nested `pagination` object,
  which the Stellar SDK silently ignores, so page 2+ requests failed against
  live RPC with `startLedger must be positive`. They are now sent as the
  top-level fields the SDK expects.
- Bumped `@stellar/stellar-sdk` to `^17.5.0`; the previous `^17.1.0` could
  not decode protocol 30 ledger headers from current testnet.

## [3.0.0] - 2026-09-19

### Added

- Safe windowed Soroban RPC event retrieval.
- Unlimited internal cursor pagination.
- Event-ID deduplication across pagination and processing boundaries.
- Durable file checkpointing with atomic replacement.
- Unified checkpoint management and explicit rewind support.
- Backfill and historical replay.
- Backfill/live handoff protection.
- Ledger consistency and reorg recovery primitives.
- RPC health and retention inspection.
- Configurable RPC failover.
- Circuit-breaker protection.
- Adaptive rate-limit handling.
- Exponential retry with jitter and maximum delay.
- Event filtering and custom predicates.
- Deterministic event querying.
- Memory and SQLite event stores.
- Event processing pipelines.
- JSONL and CSV export.
- Streaming export.
- Optional dead-letter queue primitives.
- CLI commands for status, backfill, replay, and health inspection.
- TypeScript declarations.
- Packed npm-consumer verification.

### Compatibility

- Node.js `22.12.0` or newer is required.
- Checkpoint APIs were unified around the `CheckpointManager` and raw checkpoint-store contract.
- `SqliteEventStore` is the public SQLite store name.
- `limit: null` is supported for unlimited internal/public event retrieval.
- v3 represents a major API/reliability boundary.

## [2.0.2]

Previous release.
