import test from 'node:test';
import assert from 'node:assert/strict';
import { SorobanEventStreamer } from '../src/index.js';

function streamerWithHealth(health) {
  const s = new SorobanEventStreamer('https://example.invalid');
  s.server = { getHealth: async () => health };
  return s;
}

test('doctor reports gap when checkpoint aged out of retention', async () => {
  const s = streamerWithHealth({ status: 'healthy', latestLedger: 2000, oldestLedger: 1000, ledgerRetentionWindow: 1001 });
  const report = await s.doctor({ checkpointLedger: 900 });
  assert.equal(report.ok, false);
  assert.deepEqual(report.gap, { fromLedger: 901, toLedger: 999, missedLedgers: 99 });
  assert.equal(report.lagLedgers, 1100);
});

test('doctor ok when checkpoint inside retention', async () => {
  const s = streamerWithHealth({ status: 'healthy', latestLedger: 2000, oldestLedger: 1000, ledgerRetentionWindow: 1001 });
  const report = await s.doctor({ checkpointLedger: 1500 });
  assert.equal(report.ok, true);
  assert.equal(report.gap, null);
});
