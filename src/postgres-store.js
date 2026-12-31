import { encodeValue, decodeValue } from './store.js';
// Postgres event + checkpoint store. No bundled driver: pass a `pg` Pool/Client
// (anything with query(text, params)). Event insert + checkpoint advance can
// run in one transaction via putWithCheckpoint().
export class PostgresEventStore {
  #db; #table;
  constructor(db, { table = 'soroban_events' } = {}) {
    if (!db || typeof db.query !== 'function') throw new TypeError('db with query() required');
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(table)) throw new TypeError('invalid table name');
    this.#db = db; this.#table = table;
  }
  async init() {
    await this.#db.query(`CREATE TABLE IF NOT EXISTS ${this.#table} (
      id TEXT PRIMARY KEY, ledger BIGINT NOT NULL,
      transaction_index INT, operation_index INT, payload JSONB NOT NULL)`);
    await this.#db.query(`CREATE INDEX IF NOT EXISTS idx_${this.#table}_ledger ON ${this.#table}(ledger)`);
    await this.#db.query(`CREATE TABLE IF NOT EXISTS ${this.#table}_checkpoints (
      key TEXT PRIMARY KEY, ledger BIGINT NOT NULL)`);
  }
  async put(event) {
    await this.#db.query(
      `INSERT INTO ${this.#table} (id, ledger, transaction_index, operation_index, payload)
       VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO UPDATE SET ledger=EXCLUDED.ledger, transaction_index=EXCLUDED.transaction_index, operation_index=EXCLUDED.operation_index, payload=EXCLUDED.payload`,
      [String(event.id), event.ledger, event.transactionIndex ?? null,
       event.operationIndex ?? null, JSON.stringify(encodeValue(event))]);
    return event;
  }
  async putWithCheckpoint(event, checkpointLedger, key = 'default') {
    let client = this.#db; if (typeof this.#db.connect === 'function') { const c = await this.#db.connect(); if (c && typeof c.query === 'function') client = c; }
    try {
      await client.query('BEGIN');
      const store = new PostgresEventStore(client, { table: this.#table });
      await store.put(event);
      await client.query(
        `INSERT INTO ${this.#table}_checkpoints (key, ledger) VALUES ($1,$2)
         ON CONFLICT (key) DO UPDATE SET ledger = GREATEST(${this.#table}_checkpoints.ledger, EXCLUDED.ledger)`,
        [key, checkpointLedger]);
      await client.query('COMMIT');
    } catch (e) { await client.query('ROLLBACK'); throw e; }
    finally { client.release?.(); }
  }
  async get(id) {
    const r = await this.#db.query(`SELECT payload FROM ${this.#table} WHERE id=$1`, [String(id)]);
    return r.rows[0] ? decodeValue(r.rows[0].payload) : null;
  }
  async list({ startLedger = 0, endLedger = Number.MAX_SAFE_INTEGER, limit = 1000, offset = 0 } = {}) {
    const r = await this.#db.query(
      `SELECT payload FROM ${this.#table} WHERE ledger BETWEEN $1 AND $2
       ORDER BY ledger, transaction_index NULLS LAST, operation_index NULLS LAST, id LIMIT $3 OFFSET $4`,
      [startLedger, endLedger, limit, offset]);
    return r.rows.map(row => decodeValue(row.payload));
  }
  async has(id) { return (await this.get(id)) !== null; }
  async delete(id) { await this.#db.query(`DELETE FROM ${this.#table} WHERE id=$1`,[String(id)]); }
  async count() { const r=await this.#db.query(`SELECT COUNT(*)::int AS c FROM ${this.#table}`); return r.rows[0].c; }
  async deleteRange(start,end){ await this.#db.query(`DELETE FROM ${this.#table} WHERE ledger BETWEEN $1 AND $2`,[start,end]); }
  async clearEvents(){ await this.#db.query(`DELETE FROM ${this.#table}`); }
  async clearCheckpoint(key){ await this.#db.query(`DELETE FROM ${this.#table}_checkpoints WHERE key=$1`,[key]); }
  async clear(key) { if (key) { await this.#db.query(`DELETE FROM ${this.#table}_checkpoints WHERE key=$1`,[key]); return; } await this.#db.query(`DELETE FROM ${this.#table}`); }
  async rewind(key, ledger) { await this.#db.query(`INSERT INTO ${this.#table}_checkpoints (key, ledger) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET ledger=EXCLUDED.ledger`,[key,ledger]); }
  async load(key = 'default') { const v = await this.resumeFrom(key, null); return v; }
  async resumeFrom(key = 'default', fallback = 1) {
    const r = await this.#db.query(`SELECT ledger FROM ${this.#table}_checkpoints WHERE key=$1`, [key]);
    return r.rows[0] ? Number(r.rows[0].ledger) : fallback;
  }
  async save(key, ledger) {
    await this.#db.query(
      `INSERT INTO ${this.#table}_checkpoints (key, ledger) VALUES ($1,$2)
       ON CONFLICT (key) DO UPDATE SET ledger = GREATEST(${this.#table}_checkpoints.ledger, EXCLUDED.ledger)`,
      [key, ledger]);
  }
}
