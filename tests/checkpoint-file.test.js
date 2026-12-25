import test from 'node:test';
import assert from 'node:assert/strict';

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promises as fs } from 'node:fs';

import {
  CheckpointError,
  FileCheckpointStore
} from '../src/index.js';

async function tempDirectory() {
  return mkdtemp(
    path.join(os.tmpdir(), 'soroban-events-checkpoint-')
  );
}

test('file checkpoint starts empty', async () => {
  const directory = await tempDirectory();

  try {
    const store = new FileCheckpointStore(directory);

    assert.equal(
      await store.load('worker-1'),
      null
    );
  } finally {
    await rm(directory, {
      recursive: true,
      force: true
    });
  }
});

test('file checkpoint survives a new store instance', async () => {
  const directory = await tempDirectory();

  try {
    const first = new FileCheckpointStore(directory);

    await first.save('worker-1', 12345);

    const second = new FileCheckpointStore(directory);

    assert.equal(
      await second.load('worker-1'),
      12345
    );
  } finally {
    await rm(directory, {
      recursive: true,
      force: true
    });
  }
});

test('file checkpoint cannot move backwards', async () => {
  const directory = await tempDirectory();

  try {
    const store = new FileCheckpointStore(directory);

    await store.save('worker-1', 100);

    await assert.rejects(
      () => store.save('worker-1', 99),
      CheckpointError
    );

    assert.equal(
      await store.load('worker-1'),
      100
    );
  } finally {
    await rm(directory, {
      recursive: true,
      force: true
    });
  }
});

test('different checkpoint keys are isolated', async () => {
  const directory = await tempDirectory();

  try {
    const store = new FileCheckpointStore(directory);

    await store.save('worker-a', 100);
    await store.save('worker-b', 500);

    assert.equal(
      await store.load('worker-a'),
      100
    );

    assert.equal(
      await store.load('worker-b'),
      500
    );
  } finally {
    await rm(directory, {
      recursive: true,
      force: true
    });
  }
});

test('clear removes a file checkpoint', async () => {
  const directory = await tempDirectory();

  try {
    const store = new FileCheckpointStore(directory);

    await store.save('worker-1', 100);
    await store.clear('worker-1');

    assert.equal(
      await store.load('worker-1'),
      null
    );
  } finally {
    await rm(directory, {
      recursive: true,
      force: true
    });
  }
});

test('checkpoint keys are safely encoded into filenames', async () => {
  const directory = await tempDirectory();

  try {
    const store = new FileCheckpointStore(directory);
    const key = 'worker/a?b#c';

    await store.save(key, 42);

    assert.equal(
      await store.load(key),
      42
    );
  } finally {
    await rm(directory, {
      recursive: true,
      force: true
    });
  }
});

test('invalid checkpoint file is rejected', async () => {
  const directory = await tempDirectory();

  try {
    const store = new FileCheckpointStore(directory);
    const key = 'worker-1';

    await store.save(key, 100);

    const file = path.join(
      directory,
      `${encodeURIComponent(key)}.json`
    );

    await writeFile(
      file,
      '{"broken":true}\n',
      'utf8'
    );

    await assert.rejects(
      () => store.load(key),
      /invalid checkpoint file format/
    );
  } finally {
    await rm(directory, {
      recursive: true,
      force: true
    });
  }
});

test('checkpoint file is valid JSON on disk', async () => {
  const directory = await tempDirectory();

  try {
    const store = new FileCheckpointStore(directory);

    await store.save('worker-1', 777);

    const file = path.join(
      directory,
      `${encodeURIComponent('worker-1')}.json`
    );

    const data = JSON.parse(
      await readFile(file, 'utf8')
    );

    assert.deepEqual(data, {
      version: 1,
      key: 'worker-1',
      ledger: 777
    });
  } finally {
    await rm(directory, {
      recursive: true,
      force: true
    });
  }
});

test('invalid file checkpoint inputs are rejected', async () => {
  const directory = await tempDirectory();

  try {
    assert.throws(
      () => new FileCheckpointStore(''),
      /checkpoint directory must be a non-empty string/
    );

    const store = new FileCheckpointStore(directory);

    await assert.rejects(
      () => store.save('', 1),
      /checkpoint key must be a non-empty string/
    );

    await assert.rejects(
      () => store.save('worker', 0),
      /positive safe integer/
    );

    await assert.rejects(
      () => store.save('worker', 1.5),
      /positive safe integer/
    );
  } finally {
    await rm(directory, {
      recursive: true,
      force: true
    });
  }
});


test('file checkpoint can explicitly rewind', async () => {
  const directory =
    path.join(
      process.cwd(),
      '.soroban-events-checkpoint-rewind-test'
    );

  await fs.rm(
    directory,
    {
      recursive: true,
      force: true
    }
  );

  const store =
    new FileCheckpointStore(
      directory
    );

  await store.save(
    'consumer',
    100
  );

  await store.rewind(
    'consumer',
    99
  );

  assert.equal(
    await store.load('consumer'),
    99
  );

  await fs.rm(
    directory,
    {
      recursive: true,
      force: true
    }
  );
});

const corruptCheckpointCases = [
  ['malformed JSON', '{"ledger":', /invalid JSON/, SyntaxError],
  ['non-object', 'null', /invalid checkpoint file format.*object/, TypeError],
  ['array', '[]', /invalid checkpoint file format.*object/, TypeError],
  [
    'wrong version', JSON.stringify({ version: 2, key: 'worker/a', ledger: 7 }),
    /invalid checkpoint file format.*version/, TypeError
  ],
  [
    'missing key', JSON.stringify({ version: 1, ledger: 7 }),
    /invalid checkpoint file format.*key/, TypeError
  ],
  [
    'empty key', JSON.stringify({ version: 1, key: '', ledger: 7 }),
    /invalid checkpoint file format.*key/, TypeError
  ],
  [
    'missing ledger', JSON.stringify({ version: 1, key: 'worker/a' }),
    /invalid checkpoint file format.*ledger/, TypeError
  ],
  [
    'invalid ledger', JSON.stringify({ version: 1, key: 'worker/a', ledger: 0 }),
    /invalid checkpoint file format.*ledger/, TypeError
  ],
  [
    'string ledger', JSON.stringify({ version: 1, key: 'worker/a', ledger: '7' }),
    /invalid checkpoint file format.*ledger/, TypeError
  ],
  [
    'mismatched key', JSON.stringify({ version: 1, key: 'synthetic-other-consumer', ledger: 7 }),
    /invalid checkpoint file format.*key.*match/, TypeError
  ]
];

for (const [label, contents, expectedMessage, Cause] of corruptCheckpointCases) {
  test(`corrupt checkpoint reports path and cause: ${label}`, async () => {
    const directory = await tempDirectory();
    const key = 'worker/a';
    const file = path.join(directory, `${encodeURIComponent(key)}.json`);
    try {
      await writeFile(file, contents, 'utf8');
      const store = new FileCheckpointStore(directory);
      await assert.rejects(() => store.load(key), error => {
        assert.ok(error instanceof CheckpointError);
        assert.ok(error.message.includes(file));
        assert.match(error.message, expectedMessage);
        assert.ok(error.cause instanceof Cause);
        assert.doesNotMatch(error.message, /synthetic-other-consumer/);
        return true;
      });
      assert.equal(await readFile(file, 'utf8'), contents);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
}

test('load preserves missing file, valid data, and caller error behavior', async () => {
  const directory = await tempDirectory();
  try {
    const store = new FileCheckpointStore(directory);
    assert.equal(await store.load('missing'), null);
    await writeFile(
      path.join(directory, 'worker.json'),
      JSON.stringify({ version: 1, key: 'worker', ledger: 7, extra: true })
    );
    assert.equal(await store.load('worker'), 7);
    await assert.rejects(() => store.load(''), TypeError);
    await assert.rejects(() => store.load(42), TypeError);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('CheckpointError preserves ordinary errors and supports an optional cause', () => {
  const legacy = new CheckpointError('legacy');
  assert.equal(legacy.name, 'CheckpointError');
  assert.equal(legacy.message, 'legacy');
  assert.equal(Object.hasOwn(legacy, 'cause'), false);

  const cause = new TypeError('synthetic cause');
  const error = new CheckpointError('wrapped', { cause });
  assert.equal(error.cause, cause);
  assert.equal(error instanceof Error, true);
});
