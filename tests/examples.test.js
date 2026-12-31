import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import * as api from '../src/index.js';

const execFileAsync = promisify(execFile);
const examplesDir = new URL('../examples/', import.meta.url);

async function exampleFiles() {
  const entries = await readdir(examplesDir);
  return entries.filter((name) => name.endsWith('.mjs')).sort();
}

test('examples exist and are documented', async () => {
  const files = await exampleFiles();
  assert.ok(files.length >= 2, 'expected at least two examples');

  const readme = await readFile(
    new URL('README.md', examplesDir),
    'utf8'
  );
  for (const file of files) {
    assert.ok(
      readme.includes(file),
      `examples/README.md should document ${file}`
    );
  }
});

test('every example import resolves to a real export', async () => {
  for (const file of await exampleFiles()) {
    const source = await readFile(new URL(file, examplesDir), 'utf8');
    const pattern =
      /import\s*\{([^}]+)\}\s*from\s*["']soroban-events["']/g;

    let found = false;
    for (const match of source.matchAll(pattern)) {
      found = true;
      for (const part of match[1].split(',')) {
        const name = part.trim().split(/\s+as\s+/)[0].trim();
        if (!name) continue;
        assert.ok(
          name in api && api[name] !== undefined,
          `${file} imports { ${name} }, which is not exported`
        );
      }
    }
    assert.ok(found, `${file} should import from "soroban-events"`);
  }
});

test('every example passes a syntax check', async () => {
  for (const file of await exampleFiles()) {
    const { fileURLToPath } = await import('node:url'); const path = fileURLToPath(new URL(file, examplesDir));
    await execFileAsync(process.execPath, ['--check', path]);
  }
});
