Maintainer self-review, not an independent security audit.

# Security audit notes (local, 2026-12-29)
- Postgres: values parameterized, table name regex validated.
- Checkpoint file: atomic rename, mode 0600, corrupt JSON throws.
- Webhook: HMAC now covers timestamp + body. Receiver must reject stale timestamps and compare constant-time.
- Docker: runs as node user.
- npm pack dry-run: 34 files, no env/checkpoint files seen.
- npm audit: could not run here, registry policy 403. Run elsewhere before release.
- Actions not pinned by SHA yet.
- RPC URL keys: library does not log rpcUrl itself; SDK errors can include request config, so redact logs before sharing.
- Old npm tokens: revoke after publish, use trusted publishing later.
