# Guides

## Event filters
RPC filters: `{ type: 'contract', contractIds: ['C...'], topics: [['transfer']] }`.
Max 5 filters / 5 contractIds per filter on RPC; larger lists are sharded
automatically. Local predicate: `createEventFilter({ contractId, topic })`.

## Retry, failover, circuit breaker
Options: `maxRetries`, `retryBaseMs`, `retryMaxMs`, `retryJitter`,
`failoverRpcUrls`, `circuitBreakerThreshold`, `circuitBreakerCooldownMs`,
`rateLimitBackoffMultiplier`. Transient/rate-limit errors retry with
exponential backoff + jitter; after the threshold the circuit opens and
requests fail over to the next endpoint.

## Metrics
`prometheusMetrics(streamer.metrics)` returns Prometheus text; see
`examples/metrics-prometheus.mjs`.

## Custom store
Implement put/get/has/delete/count/clear/list; see `examples/custom-store.mjs`.

## Live testnet smoke
`node scripts/live-verify.mjs` checks testnet RPC health, doctor lag/gap,
and samples recent events. Exit 0 = healthy. Runs every 6 hours in CI
(live-verify workflow) and on demand via workflow_dispatch.
