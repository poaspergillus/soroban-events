# soroban-events

Resilient Soroban event streaming for Node.js. Crash-safe, checkpointed, deduped.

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

Raw `getEvents` breaks: 7-day retention, pagination caps, duplicates, RPC failures, crashes lose your place. This handles all of it.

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
- SEP-41 decoding, typed events, asset normalization
- SQLite / Postgres / memory stores, webhook sink
- Archival history beyond retention, filter sharding
- `doctor` health/gap check, `watch` CLI

## Docs

Full guide: [docs/FULL-README.md](docs/FULL-README.md) · Examples: [examples/](examples/)

## Commercial support

Integration, custom pipelines, production hardening: poloniumaspergillus@proton.me

MIT

## Docker

```bash
docker run --rm -v checkpoints:/data ghcr.io/poaspergillus/soroban-events doctor --rpc https://soroban-testnet.stellar.org
```

Checkpoint volume at `/data`; `health`, `status`, `backfill` commands available.
