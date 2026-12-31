import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('TypeScript declarations expose the current public API', async () => {
  const types = await readFile('src/index.d.ts', 'utf8');

  for (const symbol of [
    'SorobanEventStreamer',
    'CheckpointManager',
    'FileCheckpointStore',
    'EventPipeline',
    'BackfillEngine',
    'EventReplay',
    'EventHandoff',
    'MemoryEventStore',
    'SqliteEventStore',
    'LedgerConsistencyTracker',
    'Metrics',
    'ReorgRecovery',
    'LiveBackfillEngine',
    'ReorgMonitor',
    'EventEngine',
    'LifecycleController',
    'MemoryDeadLetterQueue',
    'createEventFilter',
    'queryEvents',
    'createEventQuery',
    'exportEvents',
    'exportEventStream'
  ]) {
    assert.match(types, new RegExp(`\\b${symbol}\\b`), `missing ${symbol}`);
  }

  assert.match(types, /class SorobanEventStreamer/);
  assert.doesNotMatch(types, /class Streamer\\s/);
  assert.match(types, /constructor\(directory: string\)/);
  assert.match(types, /observe\(ledger:/);
  assert.match(types, /accept\(event: Event\): Event \| null/);
  // Runtime-contract regressions found in audit: declarations must not
  // promise APIs the runtime does not have.
  assert.doesNotMatch(types, /backfillRun/);
  assert.doesNotMatch(types, /eventStore\?/);
  assert.match(types, /readonly backfillEngine: BackfillEngine/);
  assert.match(types, /readonly replayEngine: EventReplay/);
  assert.match(types, /start\(options: EventEngineStartOptions\)/);
  assert.match(types, /reset\(\): this/);
  assert.match(types, /maxBufferedWindows\?: number/);
  assert.match(types, /export declare const sep41/);
  assert.match(types, /constructor\(filename\?: string\)/);
});

test('package requires the Node runtime supported by the Stellar SDK', async () => {
  const pkg = JSON.parse(await readFile('package.json', 'utf8'));
  assert.equal(pkg.engines.node, '>=22.12.0');
});

test('TypeScript consumer fixture compiles', async () => {
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  try {
    await promisify(execFile)('npx', ['-y','-p','typescript','tsc','--noEmit','--strict','--module','nodenext','--moduleResolution','nodenext','--target','es2022','tests/fixtures/consumer.ts'], { timeout: 120000 });
  } catch (e) {
    if (e.code === 'ENOENT') return;
    throw e;
  }
});
