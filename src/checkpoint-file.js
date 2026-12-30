import { promises as fs } from 'node:fs';
import path from 'node:path';

import { CheckpointError, assertCheckpointStore } from './checkpoint.js';

export class FileCheckpointStore {
  #queues = new Map();
  constructor(directory) {
    if (typeof directory !== 'string' || directory.length === 0) {
      throw new TypeError(
        'checkpoint directory must be a non-empty string'
      );
    }

    this.directory = path.resolve(directory);

    assertCheckpointStore(this);
  }

  async load(key) {
    validateKey(key);

    const file = this.#fileFor(key);

    let text;
    try {
      text = await fs.readFile(file, 'utf8');
    } catch (error) {
      if (error?.code === 'ENOENT') {
        return null;
      }
      throw error;
    }

    let data;
    try {
      data = JSON.parse(text);
    } catch (error) {
      throw new CheckpointError(
        `invalid checkpoint file for key: ${key} (${file}): invalid JSON`,
        { cause: error }
      );
    }

    try {
      validateStoredCheckpoint(data, key);
    } catch (error) {
      throw new CheckpointError(
        `invalid checkpoint file format: ${file}: ${error.message}`,
        { cause: error }
      );
    }

    return data.ledger;
  }

  async save(key, ledger) {
    validateKey(key);
    validateLedger(ledger);
    // Serialize saves per key so concurrent writers cannot both pass the
    // monotonicity check against the same previous value.
    const run = () => this.#withLock(key, () => this.#saveLocked(key, ledger));
    const queued = (this.#queues.get(key) ?? Promise.resolve()).then(run, run);
    this.#queues.set(key, queued.catch(() => {}));
    return queued;
  }

  async #saveLocked(key, ledger) {

    await fs.mkdir(this.directory, {
      recursive: true
    });

    const file = this.#fileFor(key);
    const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;

    const previous = await this.load(key);

    if (previous != null && ledger < previous) {
      throw new CheckpointError(
        `checkpoint cannot move backwards: ${ledger} < ${previous}`
      );
    }

    const data = {
      version: 1,
      key,
      ledger
    };

    await fs.writeFile(
      temporary,
      `${JSON.stringify(data)}\n`,
      'utf8',
      { mode: 0o600 }
    );

    await fs.rename(temporary, file);
  }

  async rewind(key, ledger) {
    validateKey(key);
    validateLedger(ledger);
    return this.#withLock(key, () => this.#rewindLocked(key, ledger));
  }
  async #rewindLocked(key, ledger) {

    await fs.mkdir(this.directory, {
      recursive: true
    });

    const file = this.#fileFor(key);
    const temporary =
      `${file}.${process.pid}.${Date.now()}.tmp`;

    const data = {
      version: 1,
      key,
      ledger
    };

    await fs.writeFile(
      temporary,
      `${JSON.stringify(data)}\n`,
      'utf8',
      { mode: 0o600 }
    );

    await fs.rename(
      temporary,
      file
    );
  }

  async clear(key) {
    validateKey(key);
    return this.#withLock(key, () => this.#clearLocked(key));
  }
  async #clearLocked(key) {

    try {
      await fs.unlink(this.#fileFor(key));
    } catch (error) {
      if (error?.code !== 'ENOENT') {
        throw error;
      }
    }
  }

  async #withLock(key, fn) {
    await fs.mkdir(this.directory, { recursive: true });
    const lock = `${this.#fileFor(key)}.lock`;
    for (let i=0;i<200;i++) {
      try { await fs.mkdir(lock); break; }
      catch(e) { if(e.code!=='EEXIST') throw e; const st=await fs.stat(lock).catch(()=>null); if(st && Date.now()-st.mtimeMs>30000) await fs.rmdir(lock).catch(()=>{}); await new Promise(r=>setTimeout(r,25)); if(i===199) throw new CheckpointError('checkpoint lock timeout'); }
    }
    try { return await fn(); } finally { await fs.rmdir(lock).catch(()=>{}); }
  }
  #fileFor(key) {
    return path.join(
      this.directory,
      `${encodeURIComponent(key)}.json`
    );
  }
}

function validateKey(key) {
  if (typeof key !== 'string' || key.length === 0) {
    throw new TypeError(
      'checkpoint key must be a non-empty string'
    );
  }
}

function validateLedger(ledger) {
  if (!Number.isSafeInteger(ledger) || ledger < 1) {
    throw new TypeError(
      'checkpoint ledger must be a positive safe integer'
    );
  }
}

function validateStoredCheckpoint(data, key) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new TypeError('checkpoint must be a JSON object');
  }

  if (data.version !== 1) {
    throw new TypeError('checkpoint version must be 1');
  }

  validateKey(data.key);
  if (data.key !== key) {
    throw new TypeError('checkpoint key does not match the requested key');
  }

  validateLedger(data.ledger);
}
