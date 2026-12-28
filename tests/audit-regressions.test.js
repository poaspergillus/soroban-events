import test from 'node:test';
import assert from 'node:assert/strict';
import { createWebhookSink, smartResume } from '../src/index.js';
import { PostgresEventStore } from '../src/postgres-store.js';

test('webhook client errors throw, checkpoint cannot advance', async () => {
  for (const status of [400,401,403]) {
    const sink = createWebhookSink({ url:'http://x', maxRetries:0, fetchImpl: async()=>({ok:false,status}) });
    await assert.rejects(()=>sink({id:'1'}), new RegExp(`webhook ${status}`));
  }
});
test('webhook retryable errors throw after retries', async () => {
  for (const status of [429,500]) {
    const sink = createWebhookSink({ url:'http://x', maxRetries:1, fetchImpl: async()=>({ok:false,status}) });
    await assert.rejects(()=>sink({id:'1'}), new RegExp(`webhook ${status}`));
  }
});
test('postgres checkpoint at event ledger replays same ledger, no skip', async () => {
  const rows=new Map(); let checkpoint=null;
  const db={ query: async (sql,params=[])=>{ if(sql.includes('INSERT INTO soroban_events (')) rows.set(params[0],params); if(sql.includes('_checkpoints')) checkpoint=params[1]; return {rows:[]}; } };
  const store=new PostgresEventStore(db);
  await store.putWithCheckpoint({id:'a',ledger:10},10,'example');
  assert.equal(checkpoint,10);
  // restart resumes at 10, second event in same ledger still processed, first deduped by id
  await store.putWithCheckpoint({id:'b',ledger:10},10,'example');
  assert.deepEqual([...rows.keys()].sort(),['a','b']);
});
test('smartResume reports historical gap honestly', async () => {
  const streamer={ getLatestLedger: async()=>1000, doctor: async()=>({gap:true,oldestLedger:900}) };
  const store={ resumeFrom: async()=>100 };
  const r=await smartResume(streamer,store);
  assert.equal(r.historicalGap,true); assert.equal(r.gapRecovered,false); assert.equal(r.requiresManualRecovery,true); assert.equal(r.fromLedger,900);
});
