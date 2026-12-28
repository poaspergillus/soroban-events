import test from 'node:test';
import assert from 'node:assert/strict';
import { createWebhookSink, smartResume, prometheusMetrics } from '../src/index.js';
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

import { RedisCheckpointStore } from '../src/extras.js';
import { CheckpointManager } from '../src/checkpoint.js';
test('redis checkpoint contract through CheckpointManager', async () => {
  const m=new Map(); const client={get:async k=>m.get(k)??null,set:async(k,v)=>m.set(k,v),del:async k=>m.delete(k)};
  const mgr=new CheckpointManager(new RedisCheckpointStore(client));
  await mgr.save(500,'consumer');
  const mgr2=new CheckpointManager(new RedisCheckpointStore(client));
  assert.equal(await mgr2.load('consumer'),500);
});
test('webhook non-retryable attempted once', async () => {
  let calls=0; const sink=createWebhookSink({url:'http://x',maxRetries:3,fetchImpl:async()=>{calls++;return{ok:false,status:400};}});
  await assert.rejects(()=>sink({id:'1'})); assert.equal(calls,1);
});

test('postgres preserves Map BigInt bytes via codec', async () => {
  let payload; const db={query:async(sql,params=[])=>{ if(sql.includes('INSERT INTO soroban_events (')) payload=params[4]; if(sql.includes('SELECT payload')) return {rows:[{payload:JSON.parse(payload)}]}; return {rows:[]}; }};
  const store=new PostgresEventStore(db);
  const ev={id:'x',ledger:1,value:new Map([['a',10n]]),bytes:new Uint8Array([1,2])};
  await store.put(ev); const got=await store.get('x');
  assert.equal(got.value.get('a'),10n); assert.deepEqual([...got.bytes],[1,2]);
});

import { createRequire } from 'node:module';
test('CJS require works on supported Node', () => {
  const req=createRequire(import.meta.url); const pkg=req('../src/index.js');
  assert.equal(typeof pkg.SorobanEventStreamer,'function');
});

test('webhook preserves Map', async () => {
  let body; const sink=createWebhookSink({url:'https://x.test',fetchImpl:async(u,o)=>{body=o.body;return{ok:true,status:200}}});
  await sink({id:'1',value:new Map([['a',1n]])});
  assert.match(body,/a/); assert.doesNotMatch(body,/"value":\{\}/);
});
test('prometheus flattens nested', () => {
  const out=prometheusMetrics({snapshot:()=>({counters:{events:5},gauges:{lag:2}})})();
  assert.match(out,/counters_events 5/);
});
