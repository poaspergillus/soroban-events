CREATE TABLE IF NOT EXISTS soroban_events (
  id TEXT PRIMARY KEY,
  ledger BIGINT NOT NULL,
  transaction_index INT,
  operation_index INT,
  payload JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_soroban_events_ledger ON soroban_events(ledger);
CREATE TABLE IF NOT EXISTS soroban_events_checkpoints (
  key TEXT PRIMARY KEY,
  ledger BIGINT NOT NULL
);
