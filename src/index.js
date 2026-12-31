export {
  SorobanEventStreamer,
  MAX_SAFE_LEDGER_SPAN,
  DEFAULT_PAGE_SIZE
} from './streamer.js';

export {
  unwrapScVal,
  decodeEvent,
  decodeSep41Event, decodeSep50Event,
  ScValDepthError
} from './decoder.js';

export {
  CheckpointError,
  CheckpointManager,
  MemoryCheckpointStore,
  isCheckpointStore,
  assertCheckpointStore
} from './checkpoint.js';

export { FileCheckpointStore } from './checkpoint-file.js';

export {
  EventPipeline,
  PipelineError
} from './pipeline.js';

export {
  BackfillEngine,
  BackfillError,
  buildWindows,
  compareEvents,
  orderBackfillEvents
} from './backfill.js';

export {
  EventHandoff,
  HandoffError
} from './handoff.js';

export {
  EventReplay,
  ReplayError,
  buildReplayWindows
} from './replay.js';

export {
  EventStoreError,
  MemoryEventStore,
  SqliteEventStore,
  isEventStore,
  assertEventStore
} from './store.js';


export {
  ConsistencyError,
  LedgerConsistencyTracker,
  isLedgerMetadata
} from './consistency.js';


export {
  Metrics,
  MetricsError,
  createMetrics
} from './metrics.js';


export {
  ReorgError,
  ReorgRecovery
} from './recovery.js';


export {
  LiveBackfillError,
  LiveBackfillEngine
} from './live-backfill.js';

export {
  ReorgMonitorError,
  ReorgMonitor
} from './reorg-monitor.js';


export {
  EventEngineError,
  EventEngine
} from './engine.js';


export {
  LifecycleError,
  LifecycleController,
  LIFECYCLE_STATES
} from './lifecycle.js';

export { DeadLetterError, MemoryDeadLetterQueue, isDeadLetterQueue } from './dead-letter.js';
export { createEventFilter, filterEvents, matchesEvent } from './event-filter.js';
export { validateEventQuery, queryEvents, createEventQuery } from './event-query.js';
export { createExporter, exportEvents, exportEventStream, DEFAULT_EXPORT_COLUMNS } from './export.js';

export { PostgresEventStore } from './postgres-store.js';
import { ReorgMonitor as _RM, ReorgMonitorError as _RME } from './reorg-monitor.js';
import { ReorgRecovery as _RR, ReorgError as _RE } from './recovery.js';
// Stellar ledgers are final on close; these guard against RPC divergence.
export const LedgerDivergenceMonitor = _RM;
export const LedgerDivergenceMonitorError = _RME;
export const LedgerDivergenceRecovery = _RR;
export const LedgerDivergenceError = _RE;
export { defineEvent, sep41, defineContractEvents } from './typed.js';
export { normalizeAssetEvent } from './normalize.js';
export { smartResume, registerPlugin, getPlugin, listPlugins } from './smart.js';
export { createWebhookSink, shardFilters, RedisCheckpointStore, MongoEventStore, prometheusMetrics, dedupeEvents, groupByContract, summarize } from './extras.js';
