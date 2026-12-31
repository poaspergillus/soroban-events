# Examples

Runnable examples for `soroban-events`. They use only the public API and
default to Stellar testnet, so you can clone the repository and run them
without any credentials.

Requirements: Node.js 22.12.0 or newer, and dependencies installed
(`npm ci` from the repository root).

## Basic streamer

Fetches a small window of recent events, then streams new events until
you press Ctrl-C.

```bash
node examples/basic-streamer.mjs
```

Expected output: the RPC URL, the latest ledger, up to 10 fetched events,
then each new event as it arrives.

Optional environment variables: `RPC_URL`, `START_LEDGER`.

## Checkpoint resume

Streams events while saving progress to a file checkpoint. Stop it with
Ctrl-C, run it again, and it resumes from the saved ledger instead of
starting over.

```bash
node examples/checkpoint-resume.mjs
# Ctrl-C, then:
node examples/checkpoint-resume.mjs
```

Expected output: on the first run, a starting ledger; on later runs,
"Resuming from checkpoint at ledger ..." followed by new events.

Optional environment variables: `RPC_URL`, `CHECKPOINT_DIR`,
`START_LEDGER`.

## CLI walkthrough

The package also ships a CLI. From the repository root:

```bash
# Is the RPC endpoint reachable?
node src/cli.js health --rpc https://soroban-testnet.stellar.org

# RPC health plus ledger retention status
node src/cli.js status --rpc https://soroban-testnet.stellar.org

# Latest ledger sequence
node src/cli.js latest --rpc https://soroban-testnet.stellar.org

# Backfill a ledger range as JSONL (or --format csv, --output <file>)
node src/cli.js backfill --rpc https://soroban-testnet.stellar.org --start <LEDGER> --end <LEDGER>

# Replay a ledger range
node src/cli.js replay --rpc https://soroban-testnet.stellar.org --start <LEDGER> --end <LEDGER>
```

Installed from npm, the same commands are available as
`npx soroban-events <command>`.

- `doctor-sep41-demo.mjs` — doctor gap/lag report plus live SEP-41 transfer decoding.

- `metrics-prometheus.mjs` — Prometheus /metrics endpoint.
- `custom-store.mjs` — minimal custom EventStore.
