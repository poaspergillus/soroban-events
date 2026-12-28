# Proof bundle

Maintainer-reported mainnet runs, 2026-12-29, package 3.3.1 line, RPC https://mainnet.sorobanrpc.com

- Kill/resume ledgers 66238674-66238824: 88,029 unique, 500 redelivered, checkpoint resumed.
- Verify ledgers 66238914-66238924: expected 3,843, stored 3,843, missing 0, unexpected 0.
- Mock loss test: test/loss, seeds 1-5, 0 missing, broken adapter control must fail. CI workflow loss.yml uploads reports.
- Live testnet smoke: workflow live-verify.yml, cron every 6 hours, doctor + sample events. This is a smoke check, not completeness proof.

Limits: one RPC provider, short ranges, no 7-day soak, no independent review yet. Reproduce verify with CLI verify --rpc --contract --from --to --ids-file.
