import test from 'node:test';
import assert from 'node:assert/strict';

import { SorobanEventStreamer } from '../src/index.js';

function makeStreamer({ latest, events = [] }) {
  const streamer = new SorobanEventStreamer(
    'https://example.invalid',
    { pollInterval: 5 }
  );
  const fetches = [];
  streamer.getLatestLedger = async () => latest;
  streamer.getEventsWindowed = async ({ startLedger, endLedger }) => {
    fetches.push([startLedger, endLedger]);
    return events.filter(
      e => e.ledger >= startLedger && e.ledger <= endLedger
    );
  };
  return { streamer, fetches };
}

test('stream over empty ledgers advances, sleeps and aborts', async () => {
  const { streamer, fetches } = makeStreamer({ latest: 100 });
  const saves = [];
  const checkpoint = {
    resumeFrom: async () => 90,
    save: async (ledger, key) => saves.push([ledger, key])
  };
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 30);

  const seen = [];
  for await (const event of streamer.stream({
    startLedger: 90,
    checkpoint,
    checkpointKey: 'k',
    signal: controller.signal
  })) {
    seen.push(event);
  }

  assert.deepEqual(seen, []);
  // Empty window scanned once; cursor moved past latest instead
  // of refetching [90,100] in a tight loop.
  assert.deepEqual(fetches, [[90, 100]]);
  assert.deepEqual(saves, [[101, 'k']]);
});

test('stream advances past empty tail after last event', async () => {
  const { streamer, fetches } = makeStreamer({
    latest: 100,
    events: [{ id: 'e1', ledger: 95 }]
  });
  const saves = [];
  const checkpoint = {
    resumeFrom: async () => 90,
    save: async ledger => saves.push(ledger)
  };
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 30);

  const seen = [];
  for await (const event of streamer.stream({
    startLedger: 90,
    checkpoint,
    signal: controller.signal
  })) {
    seen.push(event.id);
  }

  assert.deepEqual(seen, ['e1']);
  assert.deepEqual(fetches, [[90, 100]]);
  assert.deepEqual(saves, [96, 101]);
});

test('consume over empty ledgers advances checkpoint', async () => {
  const { streamer, fetches } = makeStreamer({ latest: 50 });
  const saves = [];
  const checkpoint = {
    resumeFrom: async () => 40,
    save: async ledger => saves.push(ledger)
  };
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 30);

  const processed = await streamer.consume({
    startLedger: 40,
    checkpoint,
    signal: controller.signal,
    onEvent: async () => {}
  });

  assert.equal(processed, 0);
  assert.deepEqual(fetches, [[40, 50]]);
  assert.deepEqual(saves, [51]);
});
