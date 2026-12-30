import { rpc } from '@stellar/stellar-sdk';
import { decodeEvent } from './decoder.js';
import { LedgerConsistencyTracker } from './consistency.js';
import { Metrics } from './metrics.js';
import { shardFilters } from './extras.js';

export const MAX_SAFE_LEDGER_SPAN = 9500;
export const DEFAULT_PAGE_SIZE = 1000;

function sleep(ms, signal) {
  return new Promise(resolve => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      resolve();
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function classifyError(error) {
  const message = [error?.message, error?.cause?.message, error?.cause?.code, error?.code].filter(Boolean).join(' ').toLowerCase() || String(error).toLowerCase();

  const status =
    error?.response?.status ??
    error?.status ??
    error?.statusCode;

  if (status === 429 || message.includes('429') || message.includes('rate limit')) {
    return 'rate-limit';
  }

  if (
    status >= 500 ||
    message.includes('timeout') ||
    message.includes('timed out') ||
    message.includes('econnreset') ||
    message.includes('socket') ||
    message.includes('fetch failed') ||
    message.includes('network') ||
    message.includes('econnrefused') ||
    message.includes('etimedout') ||
    message.includes('eai_again')
  ) {
    return 'transient';
  }

  return 'fatal';
}

export class SorobanEventStreamer {
  constructor(rpcUrl, options = {}) {
    if (!rpcUrl) {
      throw new TypeError('rpcUrl is required');
    }

    this.rpcUrls = [
      rpcUrl,
      ...(options.failoverRpcUrls || [])
    ].filter(Boolean);

    this.serverOptions = options.serverOptions || {};
    this.rpcIndex = 0;
    this.server = new rpc.Server(
      this.rpcUrls[0],
      this.serverOptions
    );

    this.metrics =
      options.metrics instanceof Metrics
        ? options.metrics
        : new Metrics();

    this.pollInterval = options.pollInterval ?? 3000;

    const windowSize = options.windowSize ?? MAX_SAFE_LEDGER_SPAN;
    if (!Number.isInteger(windowSize) || windowSize < 1) {
      throw new TypeError("windowSize must be a positive integer");
    }

    this.windowSize = Math.min(windowSize, MAX_SAFE_LEDGER_SPAN);

    const pageSize = options.pageSize ?? DEFAULT_PAGE_SIZE;
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 10000) {
      throw new TypeError("pageSize must be an integer between 1 and 10000");
    }

    this.pageSize = pageSize;

    this.maxRetries = options.maxRetries ?? 3;
    this.retryBaseMs = options.retryBaseMs ?? 500;
    this.retryMaxMs = options.retryMaxMs ?? 30000;
    this.retryJitter = options.retryJitter ?? 0.2;
    this.rateLimitBackoffMultiplier =
      options.rateLimitBackoffMultiplier ?? 2;
    this.adaptiveRateLimit = options.adaptiveRateLimit !== false;
    this.lastRateLimitAt = 0;
    this.rateLimitDelayMs = 0;
    this.circuitBreakerThreshold =
      options.circuitBreakerThreshold ?? 3;
    this.circuitBreakerCooldownMs =
      options.circuitBreakerCooldownMs ?? 30000;
    this.rpcFailureCount = 0;
    this.circuitOpenedAt = 0;
  }

  async getHealth() {
    const health = await this.server.getHealth();

    return {
      status: health?.status ?? null,
      latestLedger: Number.isSafeInteger(health?.latestLedger)
        ? health.latestLedger
        : null,
      oldestLedger: Number.isSafeInteger(health?.oldestLedger)
        ? health.oldestLedger
        : null,
      ledgerRetentionWindow:
        Number.isSafeInteger(health?.ledgerRetentionWindow)
          ? health.ledgerRetentionWindow
          : null
    };
  }

  async checkRetention(startLedger) {
    if (
      !Number.isSafeInteger(startLedger) ||
      startLedger < 1
    ) {
      throw new TypeError(
        'startLedger must be a positive safe integer'
      );
    }

    const health = await this.getHealth();

    return {
      retained:
        health.oldestLedger == null ||
        startLedger >= health.oldestLedger,
      startLedger,
      oldestLedger: health.oldestLedger,
      latestLedger: health.latestLedger,
      ledgerRetentionWindow:
        health.ledgerRetentionWindow
    };
  }

  // Gap detection: is a checkpoint still inside RPC retention, and how
  // far behind latest is it? Fails loudly instead of silently skipping
  // ledgers that aged out of the retention window.
  async doctor({ checkpointLedger = null } = {}) {
    if (
      checkpointLedger != null &&
      (!Number.isSafeInteger(checkpointLedger) || checkpointLedger < 1)
    ) {
      throw new TypeError(
        'checkpointLedger must be a positive safe integer'
      );
    }
    const health = await this.getHealth();
    const { latestLedger, oldestLedger } = health;
    const nextLedger =
      checkpointLedger == null ? null : checkpointLedger + 1;
    const gap =
      nextLedger != null &&
      oldestLedger != null &&
      nextLedger < oldestLedger
        ? { fromLedger: nextLedger, toLedger: oldestLedger - 1,
            missedLedgers: oldestLedger - nextLedger }
        : null;
    return {
      healthy: health.status === 'healthy',
      status: health.status,
      latestLedger,
      oldestLedger,
      ledgerRetentionWindow: health.ledgerRetentionWindow,
      checkpointLedger,
      lagLedgers:
        checkpointLedger != null && latestLedger != null
          ? Math.max(0, latestLedger - checkpointLedger)
          : null,
      gap,
      ok: health.status === 'healthy' && gap == null
    };
  }

  async checkRpcHealth() {
    const health = await this.getHealth();

    return {
      healthy: health.status === 'healthy',
      status: health.status,
      latestLedger: health.latestLedger,
      oldestLedger: health.oldestLedger,
      ledgerRetentionWindow:
        health.ledgerRetentionWindow
    };
  }

  async isLedgerAvailable(ledger) {
    if (!Number.isSafeInteger(ledger) || ledger < 1) {
      throw new TypeError(
        'ledger must be a positive safe integer'
      );
    }

    const health = await this.getHealth();

    if (health.oldestLedger == null) {
      return true;
    }

    return ledger >= health.oldestLedger;
  }

  async getLatestLedger(options = {}) {
    let response;
    for (let attempt = 0; ; attempt++) {
      try { response = await this.server.getLatestLedger(); break; }
      catch (error) {
        if (classifyError(error) === 'fatal' || attempt >= this.maxRetries) throw error;
        await sleep(Math.min(this.retryMaxMs, this.retryBaseMs * 2 ** attempt));
      }
    }

    if (options?.metadata === true) {
      return {
        sequence: response.sequence,
        hash: response.id ?? null,
        closeTime: response.closeTime ?? null,
        protocolVersion: response.protocolVersion ?? null
      };
    }

    return response.sequence;
  }

  async requestLedgerWithRetry(request, signal) {
    // Shared RPC policy: same circuit breaker, failover, adaptive
    // rate-limit, jitter and abort handling as event retrieval.
    return this.requestWithRetry(request, signal, 'getLedgers');
  }

  async getLedgerHistory({
    startLedger,
    endLedger,
    limit = 200,
    signal,
    consistency = null
  } = {}) {
    if (
      !Number.isSafeInteger(startLedger) ||
      startLedger < 1
    ) {
      throw new TypeError(
        'startLedger must be a positive safe integer'
      );
    }

    if (
      endLedger != null &&
      (
        !Number.isSafeInteger(endLedger) ||
        endLedger < startLedger
      )
    ) {
      throw new TypeError(
        'endLedger must be a safe integer >= startLedger'
      );
    }

    if (
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 1000
    ) {
      throw new TypeError(
        'limit must be a safe integer between 1 and 1000'
      );
    }

    const consistencyTracker =
      consistency == null
        ? new LedgerConsistencyTracker()
        : consistency;

    if (
      typeof consistencyTracker.observe !== 'function'
    ) {
      throw new TypeError(
        'consistency must implement observe()'
      );
    }

    const ledgers = [];
    let cursor = null;
    let expectedStart = startLedger;
    let pageCount = 0;

    while (!signal?.aborted) {
      // getLedgers passes the request through to the RPC unchanged,
      // which expects the page size inside `pagination`; a top-level
      // `limit` is ignored (verified live: default page size applies).
      const request = {
        startLedger: expectedStart,
        pagination: { limit }
      };

      if (cursor != null) {
        request.pagination = { limit, cursor };
        delete request.startLedger;
      }

      const response =
        await this.requestLedgerWithRetry(request, signal);

      const page = Array.isArray(response?.ledgers)
        ? response.ledgers
        : [];

      pageCount++;

      if (page.length === 0) {
        break;
      }

      for (const ledger of page) {
        if (
          !ledger ||
          !Number.isSafeInteger(ledger.sequence) ||
          ledger.sequence < 1
        ) {
          throw new TypeError(
            'RPC returned invalid ledger metadata'
          );
        }

        if (
          ledger.sequence < startLedger ||
          (
            endLedger != null &&
            ledger.sequence > endLedger
          )
        ) {
          continue;
        }

        consistencyTracker.observe({
          sequence: ledger.sequence,
          hash: ledger.hash ?? null,
          previousHash:
            ledger.previousHash ??
            ledger.prevHash ??
            null
        });

        ledgers.push(ledger);
      }

      const last = page[page.length - 1];

      if (
        endLedger != null &&
        Number.isSafeInteger(last?.sequence) &&
        last.sequence >= endLedger
      ) {
        break;
      }

      const nextCursor =
        response?.cursor ?? null;

      if (nextCursor == null || nextCursor === '') {
        break;
      }

      if (nextCursor === cursor || (this._seenCursors ??= new Set()).has(nextCursor)) {
        throw new Error(
          'ledger pagination cursor did not advance'
        );
      }

      cursor = nextCursor;

      if (
        Number.isSafeInteger(last?.sequence)
      ) {
        expectedStart = last.sequence + 1;
      }

      if (pageCount > 100000) {
        throw new Error(
          'ledger pagination exceeded safety limit'
        );
      }
    }

    this.metrics.counter(
      'ledgers_verified',
      ledgers.length
    );

    return ledgers;
  }

  async verifyLedgerHistory({
    startLedger,
    endLedger,
    limit = 200,
    signal,
    consistency
  } = {}) {
    const tracker =
      consistency ??
      new LedgerConsistencyTracker();

    const ledgers =
      await this.getLedgerHistory({
        startLedger,
        endLedger,
        limit,
        signal,
        consistency: tracker
      });

    return {
      startLedger,
      endLedger:
        endLedger ??
        (ledgers.length
          ? ledgers[ledgers.length - 1].sequence
          : null),
      count: ledgers.length,
      last: tracker.last,
      ledgers
    };
  }

  async getEventsWindowed({
    startLedger,
    endLedger,
    filters = [],
    limit = 100,
    signal
  }) {
    if (!Number.isInteger(startLedger) || startLedger < 1) {
      throw new TypeError('startLedger must be a positive integer');
    }

    if (
      limit !== null &&
      (!Number.isSafeInteger(limit) || limit < 1)
    ) {
      throw new TypeError(
        'limit must be null or a positive safe integer'
      );
    }

    if (
      endLedger != null &&
      (!Number.isInteger(endLedger) || endLedger < startLedger)
    ) {
      throw new TypeError('endLedger must be >= startLedger');
    }

    const targetEnd = endLedger ?? await this.getLatestLedger();

    if (signal?.aborted) {
      throw new DOMException('Operation aborted', 'AbortError');
    }

    const results = [];
    const seen = new Set();

    let currentStart = startLedger;

    while (
      currentStart <= targetEnd &&
      (limit === null || results.length < limit)
    ) {
      if (signal?.aborted) {
        throw new DOMException('Operation aborted', 'AbortError');
      }

      const currentEndExclusive = Math.min(
        currentStart + this.windowSize,
        targetEnd + 1
      );

      const remaining =
        limit === null
          ? null
          : limit - results.length;

      const groups = shardFilters(filters);
      const events = [];
      for (const g of groups) { const w = await this.fetchWindow(currentStart, currentEndExclusive, g, remaining, signal); for (const e of w) events.push(e); }
      if (groups.length > 1) events.sort((a,b)=>(a.ledger-b.ledger)||((a.transactionIndex??0)-(b.transactionIndex??0))||((a.operationIndex??0)-(b.operationIndex??0))||String(a.id).localeCompare(String(b.id)));

      for (const raw of events) {
        if (!raw?.id || seen.has(raw.id)) continue;
        if (raw.ledger != null && (raw.ledger < startLedger || raw.ledger > targetEnd)) continue;

        seen.add(raw.id);
        results.push(decodeEvent(raw));

        if (
          limit !== null &&
          results.length >= limit
        ) {
          break;
        }
      }

      currentStart = currentEndExclusive;
    }

    this.metrics.counter(
      'events_fetched',
      results.length
    );

    return results;
  }

  async fetchWindow(
    startLedger,
    endLedgerExclusive,
    filters,
    limit,
    signal
  ) {
    const rawEvents = [];
    let cursor;

    while (
      limit === null ||
      rawEvents.length < limit
    ) {
      if (signal?.aborted) {
        throw new DOMException('Operation aborted', 'AbortError');
      }

      const remaining =
        limit === null
          ? this.pageSize
          : Math.min(
              this.pageSize,
              limit - rawEvents.length
            );

      // The Stellar SDK takes limit/cursor as top-level request fields;
      // a nested pagination object is silently ignored by it.
      const params = {
        filters,
        limit: remaining
      };

      if (cursor) {
        params.cursor = cursor;
      }

      if (!cursor) {
        params.startLedger = startLedger;
        params.endLedger = endLedgerExclusive;
      }

      const response = await this.requestWithRetry(params, signal);

      const events = response?.events ?? [];

      for (const e of events) rawEvents.push(e);

      const nextCursor = response?.cursor;

      if (!nextCursor || events.length === 0) {
        break;
      }

      if (nextCursor === cursor || (this._seenCursors ??= new Set()).has(nextCursor)) {
        throw new Error(
          `RPC pagination cursor did not advance for ledger range ${startLedger}-${endLedgerExclusive}`
        );
      }

      (this._seenCursors ??= new Set()).add(nextCursor); cursor = nextCursor;
    }
    this._seenCursors = null;
    return limit === null
      ? rawEvents
      : rawEvents.slice(0, limit);
  }

  async fetchWindowNewest(
    startLedger,
    endLedgerExclusive,
    filters,
    limit,
    signal
  ) {
    const newest = [];
    let cursor;

    while (true) {
      if (signal?.aborted) {
        throw new DOMException("Operation aborted", "AbortError");
      }

      const params = {
        filters,
        limit: this.pageSize
      };

      if (cursor) {
        params.cursor = cursor;
      }

      if (!cursor) {
        params.startLedger = startLedger;
        params.endLedger = endLedgerExclusive;
      }

      const response = await this.requestWithRetry(params, signal);
      const events = response?.events ?? [];

      for (const event of events) {
        if (!event?.id) continue;

        newest.push(event);

        if (newest.length > limit) {
          newest.shift();
        }
      }

      const nextCursor = response?.cursor;

      if (!nextCursor || events.length === 0) {
        break;
      }

      if (nextCursor === cursor || (this._seenCursors ??= new Set()).has(nextCursor)) {
        throw new Error(
          `RPC pagination cursor did not advance for ledger range ${startLedger}-${endLedgerExclusive}`
        );
      }

      cursor = nextCursor;
    }

    return newest;
  }

  circuitOpen() {
    if (this.circuitOpenedAt === 0) {
      return false;
    }

    if (
      Date.now() - this.circuitOpenedAt >=
      this.circuitBreakerCooldownMs
    ) {
      this.circuitOpenedAt = 0;
      this.rpcFailureCount = 0;
      this.metrics.counter('rpc_circuit_half_open');
      return false;
    }

    return true;
  }

  recordRpcFailure() {
    this.rpcFailureCount++;

    if (
      this.rpcFailureCount >=
      this.circuitBreakerThreshold
    ) {
      this.circuitOpenedAt = Date.now();
      this.metrics.counter('rpc_circuit_open');
    }
  }

  recordRpcSuccess() {
    this.rpcFailureCount = 0;
    this.circuitOpenedAt = 0;
  }

  switchRpc() {
    if (this.rpcUrls.length < 2) {
      return false;
    }

    this.rpcIndex =
      (this.rpcIndex + 1) % this.rpcUrls.length;

    this.server = new rpc.Server(
      this.rpcUrls[this.rpcIndex],
      this.serverOptions
    );

    this.rpcFailureCount = 0;
    this.circuitOpenedAt = 0;
    this.metrics.counter('rpc_failovers');

    return true;
  }

  async requestWithRetry(params, signal, method = 'getEvents') {
    let attempt = 0;
    let endpointsTried = 0;
    let lastError;

    while (true) {
      if (this.circuitOpen()) {
        if (endpointsTried < this.rpcUrls.length - 1) {
          endpointsTried++;
          attempt = 0;
          this.switchRpc();
          continue;
        }
        const error = new Error(
          'RPC circuit breaker is open'
        );
        error.code = 'RPC_CIRCUIT_OPEN';
        throw error;
      }

      if (signal?.aborted) {
        throw new DOMException('Operation aborted', 'AbortError');
      }

      if (
        this.adaptiveRateLimit &&
        this.rateLimitDelayMs > 0
      ) {
        await sleep(this.rateLimitDelayMs, signal);
      }

      this.metrics.counter(
        'rpc_attempts'
      );

      const stop =
        this.metrics.timer(
          method === 'getLedgers'
            ? 'rpc_ledger_request_duration_ms'
            : 'rpc_request_duration_ms'
        );

      try {
        let onAbort; const response = signal ? await Promise.race([this.server[method](params), new Promise((_,rej)=>{onAbort=()=>rej(new DOMException('Operation aborted','AbortError'));signal.addEventListener('abort',onAbort,{once:true});})]).finally(()=>signal.removeEventListener('abort',onAbort)) : await this.server[method](params);

        stop();

        this.metrics.counter(
          'rpc_requests'
        );

        this.recordRpcSuccess();

        if (
          this.adaptiveRateLimit &&
          this.rateLimitDelayMs > 0
        ) {
          this.rateLimitDelayMs =
            Math.floor(this.rateLimitDelayMs / 2);

          if (
            this.rateLimitDelayMs <
            this.retryBaseMs
          ) {
            this.rateLimitDelayMs = 0;
          }
        }

        return response;
      } catch (error) {
        stop();

        const kind = classifyError(error);

        this.metrics.counter(
          'rpc_errors'
        );

        if (kind === 'rate-limit') {
          this.metrics.counter(
            'rpc_rate_limits'
          );

          this.lastRateLimitAt = Date.now();

          if (this.adaptiveRateLimit) {
            this.rateLimitDelayMs =
              Math.min(
                this.retryMaxMs,
                Math.max(
                  this.retryBaseMs,
                  this.rateLimitDelayMs > 0
                    ? this.rateLimitDelayMs *
                      this.rateLimitBackoffMultiplier
                    : this.retryBaseMs
                )
              );
          }
        }

        lastError = error;
        this.recordRpcFailure();

        if (
          kind !== 'rate-limit' &&
          kind !== 'transient'
        ) {
          throw error;
        }

        if (attempt < this.maxRetries) {
          const exponential = Math.min(
            this.retryMaxMs,
            this.retryBaseMs * 2 ** attempt
          );

          const baseDelay =
            kind === 'rate-limit'
              ? exponential *
                this.rateLimitBackoffMultiplier
              : exponential;

          const adaptiveDelay =
            this.adaptiveRateLimit
              ? Math.max(
                  baseDelay,
                  this.rateLimitDelayMs
                )
              : baseDelay;

          const jitter =
            adaptiveDelay *
            this.retryJitter *
            Math.random();

          const delay = Math.min(
            this.retryMaxMs,
            adaptiveDelay + jitter
          );

          this.metrics.counter(
            'rpc_retries'
          );

          await sleep(delay, signal);
          attempt++;
          continue;
        }

        if (
          kind === 'transient' &&
          endpointsTried < this.rpcUrls.length - 1
        ) {
          endpointsTried++;
          attempt = 0;

          this.switchRpc();

          continue;
        }

        throw lastError;
      }
    }
  }


  async tail({
    contractId,
    limit = 10,
    maxLookbackLedgers = 50000,
    filters,
    signal
  } = {}) {
    if (limit <= 0) return [];

    const latest = await this.getLatestLedger();

    const effectiveFilters =
      filters ??
      (contractId
        ? [{ type: 'contract', contractIds: [contractId] }]
        : [{ type: 'contract' }]);

    const collected = [];
    const seen = new Set();

    let endExclusive = latest + 1;
    const minimumLedger = Math.max(
      1,
      latest - maxLookbackLedgers
    );

    while (
      endExclusive > minimumLedger &&
      collected.length < limit
    ) {
      const start = Math.max(
        minimumLedger,
        endExclusive - this.windowSize
      );

      const events = await this.fetchWindowNewest(
        start,
        endExclusive,
        effectiveFilters,
        limit,
        signal
      );

      for (let i = events.length - 1; i >= 0; i--) {
        const event = events[i];

        if (!event?.id || seen.has(event.id)) continue;

        seen.add(event.id);
        collected.unshift(decodeEvent(event));

        if (collected.length >= limit) break;
      }

      endExclusive = start;
    }

    return collected.slice(-limit);
  }

  // Archival RPC queryEvents (beta): history beyond getEvents retention.
  // Requires an archival RPC endpoint; throws if unsupported.
  async archivalQuery({ minLedger, maxLedger, filters, limit = 100, order = 'asc', signal, maxPages = 100 } = {}) {
    if (typeof this.server.queryEvents !== 'function') {
      throw new Error('archival queryEvents not supported by this SDK/RPC');
    }
    const events = [];
    let cursor;
    let scanStatus;
    for (let page = 0; page < maxPages; page++) {
      if (signal?.aborted) throw new DOMException('Operation aborted', 'AbortError');
      const req = cursor
        ? { cursor, limit }
        : { minLedger, maxLedger, filters, limit, order };
      const res = await this.requestWithRetry(req, signal, 'queryEvents');
      scanStatus = res.scanStatus;
      for (const e of res.events ?? []) events.push(decodeEvent(e));
      cursor = res.cursor;
      if (scanStatus !== 'HAS_MORE' || !cursor) break;
      if (events.length >= limit) break;
    }
    return { events, scanStatus, cursor, complete: scanStatus === 'COMPLETE' || scanStatus === 'OLDEST_REACHED' };
  }


  async consume({
    startLedger,
    filters = [],
    pollInterval = this.pollInterval,
    signal,
    checkpoint,
    checkpointKey = 'default',
    onEvent,
    maxEvents,
    pipeline = null
  } = {}) {
    if (typeof onEvent !== 'function') {
      throw new TypeError('onEvent must be a function');
    }

    if (
      pipeline != null &&
      typeof pipeline.process !== 'function'
    ) {
      throw new TypeError(
        'pipeline must implement process()'
      );
    }

    if (checkpoint != null) {
      if (
        typeof checkpoint.resumeFrom !== 'function' ||
        typeof checkpoint.save !== 'function'
      ) {
        throw new TypeError(
          'checkpoint must implement resumeFrom() and save()'
        );
      }
    }

    if (
      maxEvents != null &&
      (!Number.isSafeInteger(maxEvents) || maxEvents < 1)
    ) {
      throw new TypeError(
        'maxEvents must be a positive safe integer'
      );
    }

    let cursorLedger;

    if (startLedger != null) {
      cursorLedger = startLedger;
    } else if (checkpoint) {
      cursorLedger = await checkpoint.resumeFrom(
        checkpointKey,
        await this.getLatestLedger()
      );
    } else {
      cursorLedger = await this.getLatestLedger();
    }

    let processed = 0;

    while (!signal?.aborted) {
      const latest = await this.getLatestLedger();
      const cursorBeforeFetch = cursorLedger;

      if (cursorLedger <= latest) {
        const chunkEnd = Math.min(latest, cursorLedger + this.windowSize - 1);
        const events = await this.getEventsWindowed({
          startLedger: cursorLedger,
          endLedger: chunkEnd,
          filters,
          limit: null,
          signal
        });

        let index = 0;

        while (index < events.length) {
          if (signal?.aborted) return processed;

          const ledger = events[index].ledger;
          const ledgerEvents = [];

          while (
            index < events.length &&
            events[index].ledger === ledger
          ) {
            ledgerEvents.push(events[index]);
            index++;
          }

          let ledgerCompleted = true;

          for (const event of ledgerEvents) {
            if (signal?.aborted) return processed;

            const processedEvent = pipeline
              ? await pipeline.process(event, {
                  signal,
                  checkpointKey,
                  ledger,
                  streamer: this
                })
              : event;

            if (processedEvent !== null) {
              await onEvent(processedEvent);
              processed++;

              this.metrics.counter(
                'events_processed'
              );
            } else {
              this.metrics.counter(
                'events_dropped'
              );
            }

            if (
              maxEvents != null &&
              processed >= maxEvents
            ) {
              if (
                event !==
                ledgerEvents[ledgerEvents.length - 1]
              ) {
                ledgerCompleted = false;
              }
              break;
            }
          }

          if (ledgerCompleted) {
            if (checkpoint) {
              await checkpoint.save(
                ledger + 1,
                checkpointKey
              );

              this.metrics.counter(
                'checkpoint_saves'
              );
            }

            cursorLedger = Math.max(
              cursorLedger,
              ledger + 1
            );
          }

          if (
            maxEvents != null &&
            processed >= maxEvents
          ) {
            return processed;
          }
        }
      }

      if (
        !signal?.aborted &&
        cursorLedger <= latest &&
        cursorBeforeFetch <= latest
      ) {
        // Chunk fully scanned; remaining ledgers in chunk are empty.
        cursorLedger = Math.min(latest, cursorBeforeFetch + this.windowSize - 1) + 1;
        if (checkpoint) {
          await checkpoint.save(cursorLedger, checkpointKey);
          this.metrics.counter('checkpoint_saves');
        }
      }

      if (
        cursorLedger === cursorBeforeFetch ||
        cursorLedger > latest
      ) {
        if (signal?.aborted) return processed;

        await sleep(pollInterval, signal);
      }
    }

    return processed;
  }

  async *stream({
    startLedger,
    filters = [],
    pollInterval = this.pollInterval,
    signal,
    checkpoint,
    checkpointKey = 'default'
  } = {}) {
    if (checkpoint != null) {
      if (
        typeof checkpoint.resumeFrom !== 'function' ||
        typeof checkpoint.save !== 'function'
      ) {
        throw new TypeError(
          'checkpoint must implement resumeFrom() and save()'
        );
      }
    }

    let cursorLedger;

    if (startLedger != null) {
      cursorLedger = startLedger;
    } else if (checkpoint) {
      cursorLedger = await checkpoint.resumeFrom(
        checkpointKey,
        await this.getLatestLedger()
      );
    } else {
      cursorLedger = await this.getLatestLedger();
    }

    while (!signal?.aborted) {
      const latest = await this.getLatestLedger();

      if (cursorLedger <= latest) {
        const chunkEnd = Math.min(latest, cursorLedger + this.windowSize - 1);
        const events = await this.getEventsWindowed({
          startLedger: cursorLedger,
          endLedger: chunkEnd,
          filters,
          limit: null,
          signal
        });

        let index = 0;

        while (index < events.length) {
          if (signal?.aborted) return;

          const ledger = events[index].ledger;
          const ledgerEvents = [];

          while (
            index < events.length &&
            events[index].ledger === ledger
          ) {
            ledgerEvents.push(events[index]);
            index++;
          }

          for (const event of ledgerEvents) {
            if (signal?.aborted) return;

            yield event;
          }

          /*
           * A stream checkpoint represents the first ledger that
           * still needs processing.  It must never advance merely
           * because one event from a ledger was yielded.
           *
           * The generator cannot know that the consumer actually
           * resumed after the final event unless execution reaches
           * this point.  Therefore the checkpoint advances only
           * after every event in the ledger has been yielded.
           */
          if (checkpoint) {
            await checkpoint.save(
              ledger + 1,
              checkpointKey
            );
          }

          cursorLedger = Math.max(
            cursorLedger,
            ledger + 1
          );
        }

        /*
         * The whole window [cursor, latest] was scanned. Any
         * ledgers after the last event (or all of them, when the
         * window is empty) contain no matching events, so advance
         * past them. Without this, an empty window refetches the
         * same range in a tight loop that starves timers/abort
         * and the checkpoint never moves.
         */
        if (!signal?.aborted && cursorLedger <= chunkEnd) {
          cursorLedger = chunkEnd + 1;
          if (checkpoint) {
            await checkpoint.save(cursorLedger, checkpointKey);
          }
        }
      }

      if (cursorLedger > latest) {
        await sleep(pollInterval, signal);
      }
    }
  }
}
