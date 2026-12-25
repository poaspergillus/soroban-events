import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SorobanEventStreamer, EventEngine, LiveBackfillEngine,
  MemoryCheckpointStore, CheckpointManager, MemoryEventStore,
  ReorgMonitor, ReorgRecovery
} from '../src/index.js';

function streamer() {
  const s = new SorobanEventStreamer('https://example.invalid');
  s.getLatestLedger = async () => 100;
  s.getLedgerHistory = async () => [
    { sequence: 100, hash: 'aaa' }
  ];
  s.getEventsWindowed = async () => [];
  return s;
}

test('ReorgMonitor accepts bare-array ledger history (#23)', async () => {
  const recovery = new ReorgRecovery({});
  const monitor = new ReorgMonitor(streamer(), { recovery });
  const result = await monitor.check({
    expected: { sequence: 100, hash: 'aaa' }
  });
  assert.equal(result.reorg, false);
});

test('engines accept raw checkpoint store and manager (#24)', async () => {
  const raw = new MemoryCheckpointStore();
  const engine = new EventEngine(streamer(), { checkpoint: raw });
  assert.ok(engine.checkpoint instanceof CheckpointManager);
  await engine.handoff.commit(50);
  assert.equal(await raw.load('default'), 50);

  const manager = new CheckpointManager(new MemoryCheckpointStore());
  const live = new LiveBackfillEngine(streamer(), {
    checkpoint: manager
  });
  assert.equal(live.checkpoint, manager);

  const liveRaw = new LiveBackfillEngine(streamer(), {
    checkpoint: new MemoryCheckpointStore()
  });
  assert.ok(liveRaw.checkpoint instanceof CheckpointManager);
});

test('handoff commit works with CheckpointManager (#24)', async () => {
  const manager = new CheckpointManager(new MemoryCheckpointStore());
  const engine = new EventEngine(streamer(), { checkpoint: manager });
  // Access via public-ish path: commit through live engine handoff
  const live = new LiveBackfillEngine(streamer(), {
    checkpoint: manager
  });
  await live.handoff.commit(60);
  assert.equal(await manager.load('default'), 60);
  assert.ok(engine);
});

test('reorg invalidation deletes beyond 1000 events (#25)', async () => {
  const store = new MemoryEventStore();
  for (let i = 0; i < 1500; i++) {
    await store.put({
      id: `e${i}`, ledger: 10, type: 'contract',
      contractId: 'C', topics: [], value: null
    });
  }
  // Simulate capped list like SQLite default
  const origList = store.list.bind(store);
  store.list = opts => origList({ ...opts, limit: Math.min(opts?.limit ?? 1000, 1000) });
  const recovery = new ReorgRecovery({ store, rewindDepth: 5 });
  const result = await recovery.recover({
    affectedLedger: 10,
    latestVerifiedLedger: 12
  });
  assert.equal(result.deletedEvents, 1500);
  assert.equal(await store.count(), 0);
});

import { decodeEvent, SqliteEventStore } from '../src/index.js';
test('decodeEvent null-safe; store ordering parity', async () => {
  assert.equal(decodeEvent(null), null);
  assert.equal(decodeEvent(undefined), null);
  const mem = new MemoryEventStore();
  const sql = new SqliteEventStore(':memory:');
  const evts = [
    { id:'b', ledger:1, type:'contract', contractId:'C', topics:[], value:null },
    { id:'a', ledger:1, type:'contract', contractId:'C', topics:[], value:null, transactionIndex:0, operationIndex:0 }
  ];
  for (const e of evts) { await mem.put(e); await sql.put(e); }
  assert.deepEqual((await mem.list()).map(e=>e.id), ['a','b']);
  assert.deepEqual((await sql.list()).map(e=>e.id), ['a','b']);
  sql.close();
});
