import test from 'node:test';
import assert from 'node:assert/strict';
import { SorobanEventStreamer } from '../src/streamer.js';
import { BackfillEngine } from '../src/backfill.js';

test('failover reached under default retry/circuit settings', async () => {
  const s = new SorobanEventStreamer('https://primary.example', {
    failoverRpcUrls: ['https://secondary.example'],
    retryBaseMs: 1, retryMaxMs: 2, retryJitter: 0
  });
  let calls = 0;
  s.server = { getEvents: async () => { calls++; const e = new Error('503 unavailable'); e.response = { status: 503 }; throw e; } };
  const origSwitch = s.switchRpc.bind(s);
  s.switchRpc = () => { const r = origSwitch(); s.server = { getEvents: async () => ({ events: [], latestLedger: 1 }) }; return r; };
  const res = await s.requestWithRetry({}, null, 'getEvents');
  assert.deepEqual(res.events, []);
  assert.ok(calls >= 3);
});

test('backfill delivers in window order despite slow first window', async () => {
  const streamer = { getEventsWindowed: async ({ startLedger }) => {
    if (startLedger === 1) await new Promise(r => setTimeout(r, 50));
    return [{ id: `e${startLedger}`, ledger: startLedger }];
  }};
  const engine = new BackfillEngine(streamer, { windowSize: 1, concurrency: 2 });
  const order = [];
  await engine.run({ startLedger: 1, endLedger: 2, onEvent: async e => order.push(e.ledger) });
  assert.deepEqual(order, [1, 2]);
});
