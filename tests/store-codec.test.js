import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryEventStore, SqliteEventStore, createEventQuery } from '../src/index.js';

test('stores preserve ScVal Map, BigInt and bytes values', async () => {
  for (const store of [new MemoryEventStore(), new SqliteEventStore()]) {
    await store.put({ id: '1', ledger: 1, value: new Map([['amount', 100n], ['data', new Uint8Array([1, 2])]]) });
    const [event] = await store.list();
    assert.ok(event.value instanceof Map);
    assert.equal(event.value.get('amount'), 100n);
    assert.deepEqual([...event.value.get('data')], [1, 2]);
  }
});

test('createEventQuery is not truncated at the SQLite default limit', async () => {
  const store = new SqliteEventStore();
  for (let i = 0; i < 1005; i++) await store.put({ id: String(i), ledger: i + 1 });
  const result = await createEventQuery(store)({ limit: 5 });
  assert.equal(result.total, 1005);
});
