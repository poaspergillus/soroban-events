export type LifecycleState = 'idle' | 'running' | 'stopping' | 'stopped';

export declare const LIFECYCLE_STATES: readonly [
  'idle',
  'running',
  'stopping',
  'stopped'
];

export interface Event {
  id?: string;
  type?: string;
  ledger?: number;
  ledgerClosedAt?: string | null;
  contractId?: string | null;
  transactionIndex?: number;
  operationIndex?: number;
  txHash?: string | null;
  topics?: unknown[];
  value?: unknown;
  inSuccessfulContractCall?: boolean;
  [key: string]: unknown;
}

export interface EventFilters {
  contractId?: string;
  type?: string;
  topic?: unknown;
  topics?: unknown[];
  txHash?: string;
  ledger?: number;
  startLedger?: number;
  endLedger?: number;
  [key: string]: unknown;
}

export interface RpcHealth {
  status: string;
  latestLedger: number | null;
  oldestLedger: number | null;
  ledgerRetentionWindow: number | null;
}

export interface RpcHealthCheck extends RpcHealth {
  healthy: boolean;
}

export interface LedgerMetadata {
  sequence: number;
  hash: string | null;
  closeTime: string | null;
  protocolVersion: number | null;
}

export interface StreamerOptions {
  serverOptions?: Record<string, unknown>;
  failoverRpcUrls?: string[];
  pollInterval?: number;
  windowSize?: number;
  pageSize?: number;
  maxRetries?: number;
  retryBaseMs?: number;
  retryMaxMs?: number;
  retryJitter?: number;
  rateLimitBackoffMultiplier?: number;
  adaptiveRateLimit?: boolean;
  circuitBreakerThreshold?: number;
  circuitBreakerCooldownMs?: number;
  metrics?: Metrics;
}

export interface GetEventsWindowedOptions {
  startLedger: number;
  endLedger?: number;
  filters?: EventFilters[];
  limit?: number | null;
  signal?: AbortSignal;
}

export interface ConsumeOptions {
  startLedger?: number;
  filters?: EventFilters[];
  maxEvents?: number;
  signal?: AbortSignal;
  pipeline?: EventPipeline;
  checkpoint?: CheckpointManager | CheckpointStore;
  checkpointKey?: string;
  onEvent?: (event: Event, context?: unknown) => unknown | Promise<unknown>;
  handler?: (event: Event, context?: unknown) => unknown | Promise<unknown>;
  [key: string]: unknown;
}

export interface StreamOptions {
  startLedger?: number;
  filters?: EventFilters[];
  pollInterval?: number;
  signal?: AbortSignal;
  checkpoint?: CheckpointManager | CheckpointStore;
  checkpointKey?: string;
  [key: string]: unknown;
}

export declare const MAX_SAFE_LEDGER_SPAN: number;
export declare const DEFAULT_PAGE_SIZE: number;

export declare class SorobanEventStreamer {
  constructor(rpcUrl: string, options?: StreamerOptions);

  getLatestLedger(options?: {
    metadata?: false;
  }): Promise<number>;

  getLatestLedger(options: {
    metadata: true;
  }): Promise<LedgerMetadata>;

  getEventsWindowed(
    options: GetEventsWindowedOptions
  ): Promise<Event[]>;

  tail(options?: {
    contractId?: string;
    limit?: number;
    maxLookbackLedgers?: number;
    filters?: EventFilters[];
    signal?: AbortSignal;
  }): Promise<Event[]>;

  consume(options: ConsumeOptions): Promise<unknown>;

  stream(options?: StreamOptions): AsyncGenerator<Event, void, unknown>;

  getHealth(): Promise<RpcHealth>;

  checkRetention(startLedger: number): Promise<{
    retained: boolean;
    startLedger: number;
    oldestLedger: number | null;
    latestLedger: number | null;
    ledgerRetentionWindow: number | null;
  }>;

  checkRpcHealth(): Promise<RpcHealthCheck>;

  doctor(options?: { checkpointLedger?: number }): Promise<{
    healthy: boolean;
    status: string;
    latestLedger: number | null;
    oldestLedger: number | null;
    ledgerRetentionWindow: number | null;
    checkpointLedger: number | null;
    lagLedgers: number | null;
    gap: { fromLedger: number; toLedger: number; missedLedgers: number } | null;
    ok: boolean;
  }>;

  isLedgerAvailable(ledger: number): Promise<boolean>;

  switchRpc(): boolean;

  getLedgerHistory(options: {
    startLedger: number;
    endLedger?: number;
    limit?: number;
    signal?: AbortSignal;
  }): Promise<unknown>;

  verifyLedgerHistory(options: {
    startLedger: number;
    endLedger?: number;
    signal?: AbortSignal;
  }): Promise<unknown>;
}

export declare class ScValDepthError extends Error {}

export declare function unwrapScVal(
  value: unknown,
  options?: { maxDepth?: number }
): unknown;

export declare function decodeEvent(
  rawEvent: unknown,
  options?: { maxDepth?: number; strict?: boolean }
): Event | null;

export type Sep41EventType = 'transfer' | 'mint' | 'burn' | 'clawback' | 'approve';

export interface Sep41TransferEvent {
  standard: 'sep41';
  type: 'transfer';
  from: string;
  to: string;
  amount: string;
  toMuxedId?: string;
  toMuxedAddress?: string;
}

export interface Sep41MintEvent {
  standard: 'sep41';
  type: 'mint';
  to: string;
  amount: string;
  toMuxedId?: string;
  toMuxedAddress?: string;
}

export interface Sep41BurnEvent {
  standard: 'sep41';
  type: 'burn';
  from: string;
  amount: string;
}

export interface Sep41ClawbackEvent {
  standard: 'sep41';
  type: 'clawback';
  from: string;
  amount: string;
}

export interface Sep41ApproveEvent {
  standard: 'sep41';
  type: 'approve';
  from: string;
  spender: string;
  amount: string;
  liveUntilLedger: number;
}

export type Sep41Event =
  | Sep41TransferEvent
  | Sep41MintEvent
  | Sep41BurnEvent
  | Sep41ClawbackEvent
  | Sep41ApproveEvent;

export declare function decodeSep41Event(
  event: unknown,
  options?: { maxDepth?: number; contractIds?: string[] }
): Sep41Event | null;

export declare class CheckpointError extends Error {
  constructor(message?: string, options?: { cause?: unknown });
  cause?: unknown;
}

export interface CheckpointStore {
  load(key: string): Promise<number | null>;
  save(key: string, ledger: number): Promise<void>;
  clear(key: string): Promise<void>;
  rewind?(key: string, ledger: number): Promise<void>;
}

export interface RewindableCheckpointStore extends CheckpointStore {
  rewind(key: string, ledger: number): Promise<void>;
}

export declare class MemoryCheckpointStore implements CheckpointStore {
  load(key: string): Promise<number | null>;
  save(key: string, ledger: number): Promise<void>;
  rewind(key: string, ledger: number): Promise<void>;
  clear(key: string): Promise<void>;
}

export declare class CheckpointManager {
  constructor(
    store: CheckpointStore,
    options?: { defaultKey?: string }
  );

  load(key?: string): Promise<number | null>;
  save(ledger: number, key?: string): Promise<number>;
  rewind(ledger: number, key?: string): Promise<number>;
  clear(key?: string): Promise<void>;
  resumeFrom(key?: string, fallbackLedger?: number): Promise<number>;
}

export declare class FileCheckpointStore implements CheckpointStore {
  constructor(directory: string);

  load(key: string): Promise<number | null>;
  save(key: string, ledger: number): Promise<void>;
  rewind(key: string, ledger: number): Promise<void>;
  clear(key: string): Promise<void>;
}

export declare function isCheckpointStore(
  value: unknown
): value is CheckpointStore;

export declare function assertCheckpointStore(
  value: unknown
): CheckpointStore;

export declare class PipelineError extends Error {}

export declare class EventPipeline {
  constructor(stages?: unknown[]);

  filter(
    predicate: (event: Event, context?: unknown) => boolean | Promise<boolean>
  ): EventPipeline;

  map(
    mapper: (event: Event, context?: unknown) => unknown | Promise<unknown>
  ): EventPipeline;

  tap(
    handler: (event: Event, context?: unknown) => unknown | Promise<unknown>
  ): EventPipeline;

  process(event: Event, context?: unknown): Promise<unknown>;
  processBatch(events: Event[], context?: unknown): Promise<Event[]>;
  clear(): void;
}

export declare class BackfillError extends Error {}

export interface BackfillOptions {
  startLedger: number;
  endLedger: number;
  filters?: EventFilters[];
  pipeline?: EventPipeline | null;
  checkpoint?: CheckpointManager | CheckpointStore | null;
  checkpointKey?: string;
  signal?: AbortSignal;
  dedupe?: boolean;
  store?: EventStore | null;
  onProgress?: (progress: Record<string, unknown>) => unknown | Promise<unknown>;
  onEvent: (event: Event, context?: unknown) => unknown | Promise<unknown>;
}

export declare class BackfillEngine {
  constructor(
    streamer: SorobanEventStreamer,
    options?: {
      concurrency?: number;
      windowSize?: number;
      maxBufferedWindows?: number;
    }
  );

  readonly concurrency: number;
  readonly windowSize: number;
  readonly maxBufferedWindows: number;
  run(options: BackfillOptions): Promise<Record<string, unknown>>;
}

export declare function buildWindows(
  startLedger: number,
  endLedger: number,
  windowSize?: number
): Array<{ startLedger: number; endLedger: number }>;

export declare function compareEvents(a: Event, b: Event): number;

export declare function orderBackfillEvents(events: Event[]): Event[];

export declare class ReplayError extends Error {}

export interface ReplayOptions {
  startLedger: number;
  endLedger: number;
  filters?: EventFilters[];
  pipeline?: EventPipeline | null;
  checkpoint?: CheckpointManager | CheckpointStore | null;
  checkpointKey?: string;
  signal?: AbortSignal;
  store?: EventStore | null;
  onEvent: (event: Event, context?: unknown) => unknown | Promise<unknown>;
}

export declare class EventReplay {
  constructor(
    streamer: SorobanEventStreamer,
    options?: Record<string, unknown>
  );

  run(options: ReplayOptions): Promise<Record<string, unknown>>;
}

export declare function buildReplayWindows(
  startLedger: number,
  endLedger: number,
  windowSize?: number
): Array<{ startLedger: number; endLedger: number }>;

export declare class EventHandoff {
  constructor(options?: Record<string, unknown>);

  initialize(boundaryLedger?: number): Promise<number | null>;
  accept(event: Event): Event | null;
  acceptMany(events: Event[]): Event[];
  commit(ledger: number): Promise<number>;
  rewind(ledger: number): number;
  resetSeen(): void;
}

export declare class HandoffError extends Error {}

export declare class EventStoreError extends Error {}

export interface EventStore {
  put(event: Event): Promise<Event>;
  get(id: string): Promise<Event | null>;
  has(id: string): Promise<boolean>;
  delete(id: string): Promise<boolean>;
  list(options?: Record<string, unknown>): Promise<Event[]>;
  count(): Promise<number>;
  clear(): Promise<void>;
}

export declare class MemoryEventStore implements EventStore {
  put(event: Event): Promise<Event>;
  get(id: string): Promise<Event | null>;
  has(id: string): Promise<boolean>;
  delete(id: string): Promise<boolean>;
  list(options?: Record<string, unknown>): Promise<Event[]>;
  count(): Promise<number>;
  clear(): Promise<void>;
}

export declare class SqliteEventStore implements EventStore {
  constructor(filename?: string);

  put(event: Event): Promise<Event>;
  get(id: string): Promise<Event | null>;
  has(id: string): Promise<boolean>;
  delete(id: string): Promise<boolean>;
  list(options?: Record<string, unknown>): Promise<Event[]>;
  count(): Promise<number>;
  clear(): Promise<void>;
  close(): void;
}

export declare function isEventStore(
  value: unknown
): value is EventStore;

export declare function assertEventStore(
  value: unknown
): EventStore;

export declare class ConsistencyError extends Error {}

export interface LedgerMetadataInput {
  sequence: number;
  hash?: string | null;
  prevHash?: string | null;
  closeTime?: string | null;
  protocolVersion?: number | null;
}

export declare function isLedgerMetadata(
  value: unknown
): value is LedgerMetadataInput;

export declare class LedgerConsistencyTracker {
  constructor(options?: Record<string, unknown>);

  observe(ledger: LedgerMetadataInput): Record<string, unknown>;
  observeMany(ledgers: LedgerMetadataInput[]): Record<string, unknown>[];
  assertCurrent(sequence: number, hash?: string | null): boolean;
  reset(): void;
}

export declare class MetricsError extends Error {}

export declare class Metrics {
  constructor(options?: Record<string, unknown>);

  counter(name: string, value?: number): void;
  getCounter(name: string): number;
  increment(name: string, value?: number): void;
  setGauge(name: string, value: number): void;
  addGauge(name: string, value: number): void;
  gauge(name: string, value: number): void;
  observe(name: string, value: number): void;
  timer(name: string): () => number;
  time<T>(name: string, fn: () => T | Promise<T>): Promise<T>;
  snapshot(): Record<string, unknown>;
  toPrometheus(options?: Record<string, unknown>): string;
  reset(): void;
  merge(other: Metrics): void;
}

export declare function createMetrics(
  value?: Metrics
): Metrics;

export declare class ReorgError extends Error {}

export declare class ReorgRecovery {
  constructor(options?: {
    checkpoint?: CheckpointManager;
    store?: EventStore;
    checkpointKey?: string;
    rewindDepth?: number;
  });

  recover(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}

export declare class LiveBackfillError extends Error {}

export declare class LiveBackfillEngine {
  constructor(
    streamer: SorobanEventStreamer,
    options?: Record<string, unknown>
  );

  consumeLive(options: Record<string, unknown>): Promise<unknown>;
  establishBoundary(): Promise<{ sequence: number; [key: string]: unknown }>;
  backfillToBoundary(options?: Record<string, unknown>): Promise<unknown>;
  commitBoundary(options?: Record<string, unknown>): Promise<unknown>;
  run(options?: Record<string, unknown>): Promise<unknown>;
}

export declare class ReorgMonitorError extends Error {}

export declare class ReorgMonitor {
  constructor(
    streamer: SorobanEventStreamer,
    options: {
      recovery: ReorgRecovery;
      lookback?: number;
      interval?: number;
    }
  );

  check(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  monitor(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  checkAndRecover(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}

export declare class EventEngineError extends Error {}

export interface EventEngineStartOptions {
  startLedger: number;
  filters?: EventFilters[];
  pipeline?: EventPipeline | null;
  onEvent?: ((event: Event, context?: unknown) => unknown | Promise<unknown>) | null;
  onProgress?: ((progress: Record<string, unknown>) => unknown | Promise<unknown>) | null;
  signal?: AbortSignal | null;
  store?: EventStore | null;
}

export declare class EventEngine {
  constructor(
    streamer: SorobanEventStreamer,
    options?: Record<string, unknown>
  );

  readonly streamer: SorobanEventStreamer;
  readonly checkpoint: CheckpointManager | null;
  readonly checkpointKey: string;
  readonly store: EventStore | null;
  readonly backfillEngine: BackfillEngine;
  readonly replayEngine: EventReplay;
  readonly recovery: ReorgRecovery;
  readonly monitor: ReorgMonitor;
  readonly handoff: EventHandoff;
  readonly state: LifecycleState;
  readonly signal: AbortSignal | null;

  startLifecycle(): AbortSignal;
  start(options: EventEngineStartOptions): Promise<Record<string, unknown>>;
  stop(): boolean;
  reset(): this;
  backfill(options: BackfillOptions): Promise<Record<string, unknown>>;
  replayEvents(options: ReplayOptions): Promise<Record<string, unknown>>;
  establishHandoff(boundaryLedger?: number | null): Promise<number>;
  commitHandoff(boundaryLedger: number): Promise<number>;
  recover(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  watchReorg(options?: Record<string, unknown>): Promise<unknown>;
  consume(options: ConsumeOptions): Promise<unknown>;
}

export declare class LifecycleError extends Error {}

export declare class LifecycleController {
  constructor(options?: Record<string, unknown>);

  readonly state: LifecycleState;
  readonly signal: AbortSignal | null;

  start(): AbortSignal;
  stop(): boolean;
  reset(): this;
}

export declare class DeadLetterError extends Error {
  event: Event;
  cause?: unknown;
}

export interface DeadLetterEntry {
  id: string;
  event: Event;
  error: {
    name: string;
    message: string;
    code?: string;
    stack?: string;
    cause?: unknown;
  };
  context?: unknown;
  attempts: number;
  createdAt: string;
}

export interface DeadLetterAddOptions {
  event: Event;
  error: unknown;
  context?: unknown;
  attempts?: number;
}

export declare class MemoryDeadLetterQueue {
  constructor(options?: { maxEntries?: number });

  readonly size: number;

  add(options: DeadLetterAddOptions): Promise<DeadLetterEntry>;
  get(id: string): Promise<DeadLetterEntry | null>;
  list(options?: { limit?: number }): Promise<DeadLetterEntry[]>;
  remove(id: string): Promise<boolean>;
  retry(id: string): Promise<DeadLetterEntry | null>;
  clear(): Promise<void>;
}

export declare function isDeadLetterQueue(
  value: unknown
): value is MemoryDeadLetterQueue;

export interface EventFilterOptions {
  contractId?: string | string[];
  type?: string | string[];
  topic?: unknown | unknown[];
  txHash?: string | string[];
  ledger?: number;
  startLedger?: number;
  endLedger?: number;
  predicate?: (event: Event) => boolean;
}

export declare function createEventFilter(
  options?: EventFilterOptions
): (event: Event) => boolean;

export declare function matchesEvent(
  event: Event,
  options?: EventFilterOptions
): boolean;

export declare function filterEvents(
  events: Event[],
  options?: EventFilterOptions
): Event[];

export interface EventQueryOptions {
  startLedger?: number;
  endLedger?: number;
  limit?: number;
  offset?: number;
  contractId?: string;
  type?: string;
  txHash?: string;
}

export interface EventQueryResult {
  events: Event[];
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
}

export declare function validateEventQuery(
  options?: EventQueryOptions
): EventQueryOptions;

export declare function queryEvents(
  events: Event[],
  options?: EventQueryOptions
): EventQueryResult;

export declare function createEventQuery(
  store: EventStore
): (options?: EventQueryOptions) => Promise<EventQueryResult>;

export type ExportFormat = 'jsonl' | 'csv';

export const DEFAULT_EXPORT_COLUMNS: readonly string[];

export interface ExportOptions {
  format?: ExportFormat;
  columns?: string[];
  includeHeader?: boolean;
}

export interface EventExporter {
  format: ExportFormat;
  columns: string[];
  header(): string | null;
  encode(event: Event): string;
}

export declare function createExporter(
  options?: ExportOptions
): EventExporter;

export declare function exportEvents(
  events: Event[] | AsyncIterable<Event> | Iterable<Event>,
  options?: ExportOptions
): Promise<string>;

export declare function exportEventStream(
  events: AsyncIterable<Event> | Iterable<Event>,
  options?: ExportOptions
): AsyncGenerator<string>;


export declare class PostgresEventStore {
  constructor(db: { query(text: string, params?: unknown[]): Promise<{ rows: any[] }>; connect?: () => Promise<any> }, options?: { table?: string });
  init(): Promise<void>;
  put(event: Event): Promise<Event>;
  putWithCheckpoint(event: Event, checkpointLedger: number, key?: string): Promise<void>;
  get(id: string): Promise<Event | null>;
  list(options?: { startLedger?: number; endLedger?: number; limit?: number; offset?: number }): Promise<Event[]>;
  resumeFrom(key?: string, fallback?: number): Promise<number>;
  save(key: string, ledger: number): Promise<void>;
  has(id: string): Promise<boolean>; delete(id: string): Promise<void>; count(): Promise<number>; clear(key?: string): Promise<void>; load(key?: string): Promise<number | null>; rewind(key: string, ledger: number): Promise<void>; deleteRange(start: number, end: number): Promise<void>;
}
export declare class RedisCheckpointStore {
  constructor(client: { get(key: string): Promise<string | null>; set(key: string, value: string): Promise<unknown> }, prefix?: string);
  save(key: string, ledger: number): Promise<void>;
  resumeFrom(key?: string, fallback?: number): Promise<number>;
  load(key?: string): Promise<number | null>; clear(key?: string): Promise<void>; rewind(key: string, ledger: number): Promise<void>;
}
export declare class MongoEventStore {
  constructor(collection: any);
  put(event: Event): Promise<Event>;
  get(id: string): Promise<Event | null>;
  list(options?: { limit?: number }): Promise<Event[]>;
  has(id: string): Promise<boolean>; delete(id: string): Promise<void>; count(): Promise<number>; clear(): Promise<void>;
}
export declare function createWebhookSink(options: { url: string; secret?: string; maxRetries?: number; timeoutMs?: number; fetchImpl?: typeof fetch; allowPrivate?: boolean }): (event: Event) => Promise<{ ok: true; status: number; attempts: number }>;
export declare function shardFilters(filters?: any[]): any[][];
export declare function prometheusMetrics(metrics: { snapshot?: () => Record<string, unknown> }): () => string;

export declare const LedgerDivergenceMonitor: typeof ReorgMonitor;
export declare const LedgerDivergenceMonitorError: any;
export declare const LedgerDivergenceRecovery: any;
export declare const LedgerDivergenceError: any;
export declare function defineEvent(name: string, fields: string[]): { name: string; parse(event: Event): Record<string, unknown> | null };
export declare function normalizeAssetEvent(event: Event): Event & { asset?: string; amount?: string; toMuxedId?: string; toMuxedAddress?: string };

export interface TypedEventDefinition {
  name: string;
  parse(event: Event): Record<string, unknown> | null;
}
export declare function defineEvent(name: string, fields: string[]): TypedEventDefinition;
export declare const sep41: {
  transfer: TypedEventDefinition;
  mint: TypedEventDefinition;
  burn: TypedEventDefinition;
  approve: TypedEventDefinition;
  clawback: TypedEventDefinition;
};
export declare function normalizeAssetEvent(event: Event): Event & { asset?: string; amount?: string };
export declare function smartResume(streamer: SorobanEventStreamer, store?: { resumeFrom(key?: string, fallback?: number): Promise<number> } | null, key?: string): Promise<{ fromLedger: number; latestLedger: number; historicalGap: boolean; gapRecovered: false; requiresManualRecovery: boolean; health: unknown }>;
export declare function registerPlugin(name: string, fn: Function): void;
export declare function getPlugin(name: string): Function | undefined;
export declare function listPlugins(): string[];
export declare function dedupeEvents(events: Event[]): Event[];
export declare function groupByContract(events: Event[]): Record<string, Event[]>;
export declare function summarize(events: Event[]): { count: number; contracts: number; fromLedger: number | null; toLedger: number | null };
