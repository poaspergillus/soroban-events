# Troubleshooting

### Invalid checkpoint file

**Symptom:** Reading a checkpoint throws `CheckpointError` with the message `invalid checkpoint file for key: <key>`.

**Likely cause:** The checkpoint file is either not valid JSON or does not match the expected checkpoint format.

**What the library already does:** `FileCheckpointStore.load()` reads the file and validates its format. When the JSON is broken, it wraps the `SyntaxError` in a `CheckpointError` that names the key. `FileCheckpointStore.save()` writes to a temporary file first and then renames it, so a partially written checkpoint does not replace the last valid one. The library does not delete or repair a corrupt file automatically. (`src/checkpoint-file.js`, `FileCheckpointStore.load()`, `save()`)

**What to change:** Delete the corrupt checkpoint file, or call `FileCheckpointStore.clear(key)` to remove it, then restart from a known valid ledger. (`src/checkpoint-file.js`, `FileCheckpointStore.clear()`)

### `node:sqlite` is unavailable

**Symptom:** Creating a `SqliteEventStore` throws `EventStoreError` with the message `SQLiteEventStore requires Node.js with node:sqlite support`.

**Likely cause:** The Node.js runtime does not provide `node:sqlite`.

**What the library already does:** `SqliteEventStore` tries to load `DatabaseSync` with `process.getBuiltinModule('node:sqlite')`. When loading fails, it wraps the error in an `EventStoreError` and keeps the original error as `cause`. (`src/store.js`, `SqliteEventStore`, `requireNodeSqlite()`)

**What to change:** Upgrade to Node.js 22.13.0 or newer (22.12 requires a flag), or use `MemoryEventStore` instead. (`src/store.js`, `MemoryEventStore`; version requirement in `README.md`)

### RPC rate limiting (429)

**Symptom:** RPC requests return status 429, or an error message contains "429" or "rate limit".

**Likely cause:** The RPC endpoint is enforcing a rate limit on requests.

**What the library already does:** `classifyError()` classifies the error as `'rate-limit'`. `requestWithRetry()` counts `rpc_rate_limits`, increases `rateLimitDelayMs` when `adaptiveRateLimit` is enabled, and retries with exponential backoff and jitter up to `maxRetries` times. Once a request succeeds, it reduces `rateLimitDelayMs` by half. (`src/streamer.js`, `classifyError()`, `requestWithRetry()`)

**What to change:** Set `adaptiveRateLimit: true` in the `SorobanEventStreamer` options, and adjust `retryBaseMs`, `retryMaxMs`, `retryJitter`, or `maxRetries` to fit your RPC endpoint's rate limits. (`docs/FULL-README.md`, "Adaptive retry"; `src/streamer.js`, `SorobanEventStreamer` constructor)

### RPC circuit breaker is open

**Symptom:** A request fails with `RPC circuit breaker is open` and `error.code` set to `RPC_CIRCUIT_OPEN`.

**Likely cause:** The RPC endpoint is unavailable, so consecutive failures reached `circuitBreakerThreshold` (default 3).

**What the library already does:** `recordRpcFailure()` increments the failure count and opens the circuit when it reaches the threshold. `requestWithRetry()` then rejects new requests until `circuitOpen()` sees the cooldown `circuitBreakerCooldownMs` (default 30000 ms) elapse. `recordRpcSuccess()` clears the failure count and the open state on a successful request. (`src/streamer.js`, `recordRpcFailure()`, `circuitOpen()`, `recordRpcSuccess()`, `requestWithRetry()`)

**What to change:** Check that the configured RPC endpoint is available, and adjust `circuitBreakerThreshold` and `circuitBreakerCooldownMs` in the `SorobanEventStreamer` options. (`docs/FULL-README.md`, "Circuit breaker"; `src/streamer.js`, `SorobanEventStreamer` constructor, `recordRpcFailure()`, `circuitOpen()`)

### Failover endpoint exhaustion

**Symptom:** `requestWithRetry()` reaches `throw lastError`.

**Likely cause:** `transient` failures exhaust retry attempts.

**What the library already does:** `this.rpcUrls` contains `rpcUrl` and `...(options.failoverRpcUrls || [])`; `switchRpc()` updates `this.rpcIndex` and calls `this.metrics.counter('rpc_failovers')`; `requestWithRetry()` calls `this.switchRpc()` when `kind === 'transient' && endpointsTried < this.rpcUrls.length - 1`, otherwise `throw lastError`. (`src/streamer.js`, `SorobanEventStreamer` constructor, `switchRpc()`, `requestWithRetry()`)

**What to change:** Configure `failoverRpcUrls` in the `SorobanEventStreamer` options. The streamer can rotate through configured RPC endpoints when transient failures exhaust retry attempts. (`docs/FULL-README.md`, "RPC failover"; `src/streamer.js`, `SorobanEventStreamer` constructor)

### RPC retention window exceeded / startLedger too old

**Symptom:** `checkRetention()` returns `retained: false`.

**Likely cause:** `startLedger < health.oldestLedger`.

**What the library already does:** `getHealth()` returns `status`, `latestLedger`, `oldestLedger`, `ledgerRetentionWindow`; `checkRetention()` throws `TypeError('startLedger must be a positive safe integer')` for an invalid `startLedger`, otherwise returns `retained`, `startLedger`, `oldestLedger`, `latestLedger`, `ledgerRetentionWindow`. (`src/streamer.js`, `getHealth()`, `checkRetention()`)

**What to change:** Use `getHealth()` to view `ledgerRetentionWindow` and `oldestLedger`, then use `checkRetention()` to check `retained`. (`docs/FULL-README.md`, "RPC health"; `src/streamer.js`, `getHealth()`, `checkRetention()`)

### Aborted operations (AbortError)

**Symptom:** `AbortError` with message `Operation aborted`.

**Likely cause:** `signal?.aborted`.

**What the library already does:** `getEventsWindowed()`, `fetchWindow()`, `fetchWindowNewest()`, `requestWithRetry()` check `signal?.aborted` and throw `DOMException('Operation aborted', 'AbortError')`. (`src/streamer.js`, `getEventsWindowed()`, `fetchWindow()`, `fetchWindowNewest()`, `requestWithRetry()`)

**What to change:** The README shows `new AbortController()`, `signal: controller.signal`, and `controller.abort()`. (`docs/FULL-README.md`, "Streaming"; `src/streamer.js`, `getEventsWindowed()`, `fetchWindow()`, `fetchWindowNewest()`, `requestWithRetry()`)
