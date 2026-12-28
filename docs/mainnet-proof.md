# Mainnet proof (2026-12-29)
- Kill/resume: range 66238674-66238824, killed after 500 events, resumed from checkpoint, 88,029 unique events, 500 redelivered, checkpoint reached 66238824.
- Verify: range 66238914-66238924, expected 3,843, stored 3,843, missing 0, exit 0.
- Bugs found and fixed by this proof: stack overflow on large pages (spread push), events after endLedger leaking into windowed fetch.
- Limits: one RPC provider, short ranges, not a 7-day soak, not proof it cannot lose events.
