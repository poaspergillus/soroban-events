# soroban-events

Node.js library for streaming Soroban contract events from Stellar RPC, with checkpoints and retries.

[![CI](https://github.com/poaspergillus/soroban-events/actions/workflows/ci.yml/badge.svg)](https://github.com/poaspergillus/soroban-events/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/soroban-events.svg)](https://www.npmjs.com/package/soroban-events)
[![live-verify](https://github.com/poaspergillus/soroban-events/actions/workflows/live-verify.yml/badge.svg)](https://github.com/poaspergillus/soroban-events/actions/workflows/live-verify.yml)

## Quickstart (60 seconds)

```bash
npx soroban-events watch --network testnet
```

```js
import { SorobanEventStreamer, decodeSep41Event } from "soroban-events";

const streamer = new SorobanEventStreamer("https://soroban-testnet.stellar.org");
const latest = await streamer.getLatestLedger();

for await (const event of streamer.stream({ startLedger: latest - 100 })) {
  console.log(decodeSep41Event(event) ?? event.topics);
}
```

## Why

Raw `getEvents` has limited RPC history, pagination caps, duplicates and RPC failures. This library helps with checkpointed resume and retries. Delivery is at-least-once, so make your handler safe to run twice.

**Soroban RPC → soroban-events → your app / database**

## Install

```bash
npm install soroban-events
```

Node 22.12+ (SQLite store: 22.13+). ESM and CJS. Browser: `soroban-events/browser`.

## What you get

- Windowed fetch, cursor pagination, dedupe
- Checkpoints, backfill, replay, live stream
- Retry, failover, circuit breaker
- SEP-41 decoding (including CAP-84 `W...` muxed contract addresses), typed events, asset normalization
- SQLite / Postgres / memory stores, webhook sink
- Archival query support and filter sharding (experimental)
- `doctor` health/gap check, `watch` CLI

## Status

- Reliability test: mock RPC, seeds 1-5, 12 process kills per run, 60-88 injected RPC faults per run, about 3,000 events per run, 0 missing. This is not proof it cannot lose events, and it is not a mainnet test.
- RPC history is limited. Events older than it can be missed.
- Postgres, Redis, MongoDB, webhook, sharding, browser and archival features are experimental and not tested against live services.
- TypeScript types do not cover every API.
- In-memory dedupe keeps last 50,000 ids. Use a durable store keyed by id for uniqueness, handlers must be idempotent.
- CLI verify range is [from, to), backfill end is inclusive.
- File checkpoint store is single-writer. Do not share one file across processes.
- Experimental stores also available via `soroban-events/experimental`.

## Docs

Full guide: [docs/FULL-README.md](docs/FULL-README.md) · Examples: [examples/](examples/)

## Support and sponsorship

If your team uses this library, sponsorship and paid support help maintain it.

- Ingestion review: $400, one day, written list of loss and recovery risks and fixes. [Sample report](docs/sample-support-report.md).
- Ingestion setup: $1,600, up to four days, events into your Postgres with a verify report.
- Support: $400/month, up to 5 hours, reply within 2 working days.
- Sponsorship: any amount, one-time or monthly, via [GitHub Sponsors](https://github.com/sponsors/poaspergillus).

Payment by Stripe link on request, or email: poloniumaspergillus@proton.me
You host and operate everything. No contract audits, key handling, 24/7 cover or uptime guarantee. Library stays free under MIT.

MIT

## Docker

```bash
docker run --rm -v checkpoints:/data ghcr.io/poaspergillus/soroban-events doctor --rpc https://soroban-testnet.stellar.org
```

Volume at `/data` is for files you write there, for example backfill output or a FileCheckpointStore directory in your own script. `doctor` does not write checkpoints. `health`, `status`, `backfill` commands available.
