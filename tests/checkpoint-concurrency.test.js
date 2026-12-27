import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { FileCheckpointStore } from '../src/index.js';

test('concurrent checkpoint saves cannot move backwards', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ckpt-'));
  const store = new FileCheckpointStore(dir);
  await store.save('w', 100);
  const results = await Promise.allSettled([store.save('w', 120), store.save('w', 110)]);
  assert.equal(await store.load('w'), 120);
  assert.ok(results.some(r => r.status === 'rejected'));
});
