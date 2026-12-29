# soroban-events

[![CI](https://github.com/poaspergillus/soroban-events/actions/workflows/ci.yml/badge.svg)](https://github.com/poaspergillus/soroban-events/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/soroban-events.svg)](https://www.npmjs.com/package/soroban-events)
[![live-verify](https://github.com/poaspergillus/soroban-events/actions/workflows/live-verify.yml/badge.svg)](https://github.com/poaspergillus/soroban-events/actions/workflows/live-verify.yml)
[![npm downloads](https://img.shields.io/npm/dm/soroban-events.svg)](https://www.npmjs.com/package/soroban-events)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Resilient, windowed event streaming and XDR decoding for Soroban RPC.

## Quickstart (60 seconds)

```bash
npx soroban-events watch --network testnet
```

Or in code:

```js
import { SorobanEventStreamer, decodeSep41Event } from "soroban-events";

const streamer = new SorobanEventStreamer("https://soroban-testnet.stellar.org");
const latest = await streamer.getLatestLedger();

for await (const event of streamer.stream({ startLedger: latest - 100 })) {
  console.log(decodeSep41Event(event) ?? event.topics);
}
```

Checkpointed streaming with retries and failover. Experimental features are marked below.

`soroban-events` provides primitives for retrieving, decoding, processing, storing, replaying, and exporting Soroban contract events.

## Why `soroban-events` exists

Soroban applications increasingly depend on events as a source of application data, but consuming those events reliably from Soroban RPC requires more than making a single `getEvents` request.

Applications need to deal with bounded ledger ranges, pagination, duplicate events, temporary RPC failures, historical backfills, checkpointing, ledger divergence across RPC endpoints, event decoding, and RPC retention limits. Building these reliability mechanisms independently in every application can lead to duplicated infrastructure and difficult-to-detect data-loss bugs.

`soroban-events` provides that ingestion layer as a reusable Node.js library.

Instead of each application building its own event polling and recovery system:

**Soroban RPC → `soroban-events` → application / database / indexer**

The goal is not to replace existing Soroban indexers or data platforms. It is to provide a reusable event-ingestion foundation that applications and larger indexing systems can build on.

### The problem it solves

A production event consumer cannot assume that an RPC request will always be complete, continuous, or successful.

`soroban-events` is designed around those failure modes:

- **Large historical ranges** → bounded ledger windows
- **RPC page limits** → automatic cursor pagination
- **Repeated requests / overlapping windows** → event-ID deduplication
- **Process crashes** → persistent checkpoints
- **Historical synchronization** → backfill and replay
- **Live applications** → streaming and consumption APIs
- **RPC failures** → retries, adaptive backoff, failover, and circuit breaking
- **Ledger divergence across RPC endpoints** → consistency tracking and recovery
- **Raw ScVal/XDR payloads** → event decoding
- **RPC retention limits** → health and retention checks
- **Application persistence** → SQLite and checkpoint/storage interfaces

### Who is this for?

`soroban-events` is intended for developers building:

- Soroban applications that need durable event data
- custom indexers
- analytics pipelines
- event-driven services
- webhook and automation systems
- data ingestion pipelines
- applications that need historical backfills and live event consumption

It can be used directly by an application or as the ingestion layer underneath a larger indexing system.

## Features

- Safe windowed retrieval for ledger ranges larger than the Soroban RPC range limit.
- Cursor-based pagination.
- Event-ID deduplication.
- Unlimited internal pagination with `limit: null`.
- Reliable ledger checkpointing.
- Durable file checkpoints.
- Memory and SQLite event stores.
- Backfill and historical replay.
- Backfill/live handoff protection.
- Ledger divergence detection and recovery (RPC failover guard).
- RPC health and ledger-retention inspection.
- Configurable RPC failover.
- Circuit-breaker protection.
- Adaptive rate-limit handling.
- Exponential retry with jitter.
- Event filtering and custom predicates.
- Deterministic event querying.
- Event processing pipelines.
- JSONL and CSV export.
- Streaming export.
- Optional dead-letter queue primitives.
- CLI commands for status, backfill, replay, and health inspection.
- TypeScript declarations.
- Packed npm-consumer verification.

## Requirements

- Core package: Node.js 22.12.0 or newer (follows the Stellar SDK requirement).
- SQLite event storage: Node.js 22.13.0 or newer (`node:sqlite` is flag-gated in 22.12).

## Installation

```bash
npm install soroban-events
```

Runnable end-to-end examples live in [`examples/`](examples/README.md):
a basic streamer, a checkpoint-resume consumer, and a CLI walkthrough.

## Basic usage

```js
import { SorobanEventStreamer } from "soroban-events";

const streamer = new SorobanEventStreamer(
  "https://soroban-testnet.stellar.org"
);

const latest = await streamer.getLatestLedger();
const events = await streamer.getEventsWindowed({
  startLedger: latest - 100,
  endLedger: latest,
  limit: null
});

for (const event of events) {
  console.log(event);
}
```

## Event decoding

`decodeEvent` normalizes raw Soroban RPC events (ScVal topics/values, tx hash, contract id) into plain JavaScript objects. `decodeSep41Event` applies the SEP-41 token event preset on top of a decoded (or raw) event and returns a typed object for `transfer`, `mint`, `burn`, `clawback`, and `approve`.

**Security:** `decodeSep41Event` matches event shape only — any contract can emit a transfer-shaped event. Always verify `decoded.contractId` against your expected token contract before crediting payments.

Amounts are returned as bigint strings (no precision loss). For SEP-41 `transfer` and `mint` events:

- When `value` is a map containing `to_muxed_id`, `toMuxedId` is included. If `to` is a valid contract address (`C...`) and `toMuxedId` is a valid unsigned 64-bit decimal integer (`0` to `18446744073709551615`), `toMuxedAddress` is also surfaced as the encoded CAP-84 `W...` muxed contract address.
- When the `to` topic itself is a valid CAP-84 `W...` muxed contract address (decoded via `@stellar/stellar-sdk` 17.5+), `to` keeps the `W...` string, `toMuxedAddress` is set to that `W...` address, and `toMuxedId` is extracted from the address payload when `value` does not already specify `to_muxed_id`.
- `normalizeAssetEvent` forwards `toMuxedId` and `toMuxedAddress` when present.

```js
import { decodeEvent, decodeSep41Event } from "soroban-events";

const decoded = decodeEvent(rawRpcEvent);
const sep41 = decodeSep41Event(decoded);

if (sep41?.type === "transfer") {
  console.log(sep41.from, "->", sep41.to, sep41.amount);
  // sep41.toMuxedId / sep41.toMuxedAddress are set for muxed contract destinations
}
```

`decodeSep41Event` returns `null` for non-SEP-41 events or events whose SEP-41 shape cannot be determined.

## Latest ledger

```js
const latest = await streamer.getLatestLedger();

console.log(latest);
```

Metadata can be requested when ledger information beyond the sequence is needed:

```js
const latest = await streamer.getLatestLedger({
  metadata: true
});

console.log(latest.sequence);
console.log(latest.hash);
```

## Large event ranges

Soroban RPC limits individual ledger-range queries. `soroban-events` automatically divides large ranges into safe windows.

Internal consumers such as backfill and consume use unlimited pagination so events are not silently truncated by a default event limit.

Public window retrieval accepts either a finite limit or `null` for unlimited retrieval:

```js
// Note: RPC retains ~120,960 ledgers (~7 days); older ranges are rejected.
const latest = await streamer.getLatestLedger();
const events = await streamer.getEventsWindowed({
  startLedger: latest - 50000,
  endLedger: latest,
  limit: null
});
```

## Backfill

```js
import { BackfillEngine } from "soroban-events";

const backfill = new BackfillEngine(streamer);

const latest = await streamer.getLatestLedger();
await backfill.run({
  startLedger: latest - 50000,
  endLedger: latest,
  onEvent: async (event) => {
    console.log(event);
  }
});
```

Backfill supports checkpointing, event stores, pipelines, progress reporting, and concurrent window processing.

## Replay

```js
import { EventReplay } from "soroban-events";

const replay = new EventReplay(streamer);

const latest = await streamer.getLatestLedger();
await replay.run({
  startLedger: latest - 10000,
  endLedger: latest,
  onEvent: async (event) => {
    console.log(event);
  }
});
```

Replay supports checkpoint recovery, pipelines, persistence, and abort signals.

## Streaming

```js
const controller = new AbortController();

process.on('SIGINT', () => controller.abort());
const latest = await streamer.getLatestLedger();
for await (const event of streamer.stream({
  startLedger: latest - 100,
  signal: controller.signal
})) {
  console.log(event);
}
```

Stream checkpointing does not advance past a ledger until all events from that ledger have been successfully consumed.

## Checkpointing

Checkpoint stores use the raw store contract:

```js
await store.save(key, ledger);
const ledger = await store.load(key);
await store.clear(key);
```

For monotonic checkpoint management and explicit rewinds, use `CheckpointManager`:

```js
const manager = new CheckpointManager(store);

await manager.save(ledger, "my-consumer");

const resumeLedger = await manager.resumeFrom(
  "my-consumer",
  startLedger
);

await manager.rewind(
  rewindLedger,
  "my-consumer"
);
```

Normal checkpoint saves cannot move backwards. Explicit rewinds are used for recovery workflows.

## File checkpoints

```js
import {
  FileCheckpointStore,
  CheckpointManager
} from "soroban-events";

const store = new FileCheckpointStore("./checkpoints");
const checkpoints = new CheckpointManager(store);

await checkpoints.save(
  latest,
  "my-consumer"
);

const resumeLedger = await checkpoints.resumeFrom(
  "my-consumer",
  1
);
```

File checkpoints use atomic replacement so a partially written checkpoint does not replace the last valid checkpoint.
Loading malformed or mismatched checkpoints throws `CheckpointError` with the
resolved file path, the failed field or JSON diagnosis, and the original error
as `cause`. A missing checkpoint still returns `null`. Corrupt files are not
automatically repaired.

## Event filtering

```js
import { createEventFilter } from "soroban-events";

const filter = createEventFilter({
  contractId: "C...",
  topic: "transfer"
});

const matching = events.filter(filter);
```

Filters can match:

- contract ID
- event type
- topics
- transaction hash
- exact ledger
- ledger ranges
- multiple contracts
- custom predicates

## Event querying

```js
import { createEventQuery } from "soroban-events";

const query = createEventQuery(store);

const { events: results, total, hasMore } = await query({
  contractId: "C...",
  startLedger: latest - 10000,
  endLedger: latest,
  limit: 100
});
```

Queries provide deterministic ordering and pagination.

## Event storage

The package provides memory and SQLite event stores.

Memory storage:

```js
import { MemoryEventStore } from "soroban-events";

const store = new MemoryEventStore();

await store.put(event);

const events = await store.list({
  startLedger: latest - 10000,
  endLedger: latest
});
```

SQLite storage:

```js
import { SqliteEventStore } from "soroban-events";

const store = new SqliteEventStore("./events.db");

await store.put(event);
```

SQLite uses Node's built-in SQLite support (`node:sqlite`), which needs Node.js 22.13.0 or newer (flag-gated in 22.12).

## Event pipelines

Pipelines can filter, transform, observe, process batches, and handle event-processing failures.

```js
import { EventPipeline } from "soroban-events";

const pipeline = new EventPipeline()
  .filter((event) => event.topics?.[0] === "transfer")
  .map((event) => ({
    ...event,
    processed: true
  }))
  .tap((event) => {
    console.log("processed", event.id);
  });
```

## RPC health

```js
const health = await streamer.getHealth();

console.log(health.status);
console.log(health.latestLedger);
console.log(health.oldestLedger);
console.log(health.ledgerRetentionWindow);
```

Retention can be checked directly:

```js
const result = await streamer.checkRetention(latest - 100);

console.log(result.retained);
```

## Watch (live CLI)

```bash
npx soroban-events watch --network testnet --contract C...
```

Live decoded events as JSON lines. Ctrl+C to stop.

## Archival history (queryEvents beta)

```js
const { events, scanStatus, complete } = await streamer.archivalQuery({
  minLedger: 1000000, maxLedger: 2000000, limit: 100
});
```

Experimental. Requires an archival RPC endpoint that supports queryEvents beta. Not tested against a live archival endpoint.

## Postgres store (experimental)

```js
import { PostgresEventStore } from "soroban-events";
const store = new PostgresEventStore(pgPool);
await store.init();
await store.putWithCheckpoint(event, event.ledger, 'example');
```

Bring your own `pg` pool; no bundled driver. Not integration-tested against live Postgres yet.

## Doctor (gap / lag diagnostics)

```js
const report = await streamer.doctor({ checkpointLedger: resumeLedger });
console.log(report.ok, report.lag, report.gap);
```

CLI: `soroban-events doctor --rpc <url> --checkpoint-ledger <n>` prints JSON, exit 1 if not ok.

## RPC failover

```js
const streamer = new SorobanEventStreamer(
  "https://primary-rpc.example",
  {
    failoverRpcUrls: [
      "https://secondary-rpc.example",
      "https://third-rpc.example"
    ]
  }
);
```

The streamer can rotate through configured RPC endpoints when transient failures exhaust retry attempts.

## Circuit breaker

Circuit-breaker behavior can be configured:

```js
const streamer = new SorobanEventStreamer(
  rpcUrl,
  {
    circuitBreakerThreshold: 3,
    circuitBreakerCooldownMs: 30000
  }
);
```

The circuit protects the consumer from repeatedly hammering an unavailable RPC endpoint.

## Adaptive retry

Retry behavior supports exponential backoff, rate-limit adaptation, maximum delay, and jitter:

```js
const streamer = new SorobanEventStreamer(
  rpcUrl,
  {
    maxRetries: 3,
    retryBaseMs: 500,
    retryMaxMs: 30000,
    retryJitter: 0.2,
    adaptiveRateLimit: true
  }
);
```

## Ledger divergence recovery

Stellar ledgers have deterministic finality, so this is not Ethereum-style reorganization handling. The package provides ledger consistency tracking and recovery primitives for the divergence that can appear when switching between RPC endpoints at different ledger heights, or when a checkpoint no longer matches the ledger history an endpoint reports. The exported API names (`ReorgMonitor`, `ReorgRecovery`, `checkReorg`) are retained for compatibility.

Recovery can:

- detect ledger hash mismatches;
- determine an affected rewind point;
- rewind checkpoints;
- invalidate affected stored events;
- restore the backfill/live handoff boundary.

## Event export

JSONL:

```js
import { exportEvents } from "soroban-events";

const jsonl = await exportEvents(events, {
  format: "jsonl"
});
```

CSV:

```js
const csv = await exportEvents(events, {
  format: "csv"
});
```

Streaming export is also supported for large event collections.

## CLI

Check RPC status:

```bash
npx soroban-events status --rpc <RPC_URL>
```

Backfill a ledger range:

```bash
npx soroban-events backfill --rpc <RPC_URL> --start <LEDGER> --end <LEDGER>
```

Replay a ledger range:

```bash
npx soroban-events replay --rpc <RPC_URL> --start <LEDGER> --end <LEDGER>
```

Health information:

```bash
npx soroban-events health --rpc <RPC_URL>
```

The CLI supports JSONL and CSV export options where applicable.

### Docker

A Docker image for the CLI is published to GHCR on release tags.

```bash
docker run --rm ghcr.io/poaspergillus/soroban-events:latest status --rpc <RPC_URL>
```

```bash
docker run --rm ghcr.io/poaspergillus/soroban-events:latest health --rpc <RPC_URL>
```

```bash
docker run --rm ghcr.io/poaspergillus/soroban-events:latest backfill \
  --rpc <RPC_URL> --start <LEDGER> --end <LEDGER>
```

Mount a host directory as a volume to persist exported files or checkpoint data written by scripts that use `FileCheckpointStore`:

```bash
docker run --rm \
  -v "$PWD/data:/data" \
  ghcr.io/poaspergillus/soroban-events:latest \
  backfill --rpc <RPC_URL> --start <LEDGER> --end <LEDGER> \
  --output /data/events.jsonl
```

The container entrypoint is the `soroban-events` CLI, so CLI commands and `--rpc` options work the same as with `npx`.

## TypeScript

TypeScript declarations are included with the package.

```ts
import {
  SorobanEventStreamer,
  CheckpointManager,
  MemoryCheckpointStore
} from "soroban-events";

const store = new MemoryCheckpointStore();
const checkpoints = new CheckpointManager(store);
```

## Reliability design and limits

The library is designed around several important ingestion properties.

### Pagination safety

Large RPC ranges are split into safe ledger windows and paginated using RPC cursors.

### Event deduplication

Repeated event IDs are skipped within a run where the library tracks them. This is not a database uniqueness guarantee.

### Checkpoint safety

Consumer checkpoints are advanced only after the relevant ledger has been completely processed.

### Restart recovery

A failed consumer can resume from its last durable checkpoint and reprocess the uncommitted ledger.

### Backfill/live handoff

The handoff layer protects the transition between historical backfill and live consumption from duplicate delivery.

### Ledger divergence handling

Ledger consistency checks can detect hash mismatches and trigger controlled checkpoint rewind and storage invalidation.

### RPC resilience

Transient failures, rate limits, endpoint failures, and unavailable RPC services can be handled through retry, adaptive backoff, failover, and circuit-breaking mechanisms.

### Delivery semantics and limitations

Delivery is at-least-once. Event IDs are deduplicated within the library's processing boundaries, and checkpoints advance only after a ledger is fully processed, so a crash can replay uncommitted work. Mock loss tests (seeds 1-5) found 0 missing events; that is not proof for mainnet or every RPC provider.

The library does not guarantee exactly-once side effects in your database or application: if your handler writes to an external system and the process crashes before the checkpoint is saved, that ledger is delivered again. Use idempotent handlers keyed by event ID, and commit application state together with the checkpoint where your storage allows it. Recovery also depends on the configured checkpoint/store adapter being durable.

## Testing

Run the complete test suite:

```bash
npm test
```

Run the packed-consumer test:

```bash
npm run test:pack
```

Run the release verification suite:

```bash
npm run test:release
```

The release verification includes:

- complete test suite;
- packed npm consumer verification;
- npm pack dry-run;
- Git whitespace validation.

## v3.0.0

Version 3 is a major compatibility boundary for the expanded public API.

Before upgrading, review:

- checkpoint store method signatures;
- `CheckpointManager` usage;
- streamer `limit` behavior;
- event filtering and querying;
- event storage APIs;
- export APIs;
- pipeline APIs;
- RPC failover and retry configuration;
- TypeScript declarations;
- Node.js 22.12.0 or newer requirement.

Install the current release from npm: `npm install soroban-events`.

## Limitations

- `getEventsWindowed()` returns an in-memory array; for large ranges prefer streaming or backfill APIs.
- CLI backfill/replay are batch export commands, not checkpoint-managed consumers.
- `MemoryDeadLetterQueue` is not persistent and evicts oldest entries when full.
- TypeScript types do not cover every API.
- This is a library for applications that manage their own deployment, monitoring, and persistence — not a hosted indexer or managed service.

## Roadmap

Planned next — see the
[issue tracker](https://github.com/poaspergillus/soroban-events/issues)
for scoped, labelled tasks:

- SEP-50 v0.2.0 `metadata` / `batch_metadata` event decoding audit and tests
- Storage adapter and metrics export examples
- Benchmarks for large event ranges

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. Bug reports and feature proposals can be submitted using the repository's issue templates.

## Project status

`soroban-events` is an open-source Node.js library for Soroban event ingestion and XDR decoding. See Status in README for tested limits.

Development is focused on improving reliability, decoding, storage, backfill and replay, performance, testing, and developer experience.

Contributions are welcome. Bug reports, small improvements, tests, documentation updates, and new features are all useful.

For larger changes, please open an issue first so the scope can be discussed before implementation.

[Troubleshooting](docs/TROUBLESHOOTING.md)

## Commercial support

Using `soroban-events` in production, or need help integrating Soroban event ingestion into your application? Paid engineering support is available for:

- Soroban event ingestion integration
- Custom checkpoint and storage adapters
- RPC reliability and recovery configuration
- Production debugging and performance reviews

For an enquiry, email your use case, requirements, and expected timeline:

Contact: [poloniumaspergillus@proton.me](mailto:poloniumaspergillus@proton.me)
