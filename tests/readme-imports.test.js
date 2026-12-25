import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import * as api from '../src/index.js';

test('every README import from soroban-events resolves to a real export', async () => {
  const readme = await readFile(
    new URL('../README.md', import.meta.url),
    'utf8'
  );

  const imported = new Set();
  const pattern =
    /import\s*\{([^}]+)\}\s*from\s*["']soroban-events["']/g;

  for (const match of readme.matchAll(pattern)) {
    for (const part of match[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/)[0].trim();
      if (name) imported.add(name);
    }
  }

  assert.ok(
    imported.size > 0,
    'expected README to contain soroban-events imports'
  );

  for (const name of imported) {
    assert.ok(
      name in api,
      `README imports { ${name} } from "soroban-events", but it is not exported`
    );
    assert.notEqual(
      api[name],
      undefined,
      `README import { ${name} } resolves to undefined`
    );
  }
});
