import { createHmac } from 'node:crypto';
import { encodeValue } from './store.js';
export function createWebhookSink({ url, secret, maxRetries = 3, timeoutMs = 10000, fetchImpl = fetch } = {}) {
  if (!url) throw new TypeError('url required');
  return async (event) => {
    const body = JSON.stringify(encodeValue(event));
    const headers = { 'content-type': 'application/json', 'idempotency-key': String(event.id ?? '') };
    if (secret) { const ts = String(Math.floor(Date.now()/1000)); headers['x-timestamp']=ts; headers['x-signature'] = 'sha256=' + createHmac('sha256', secret).update(ts + '.' + body).digest('hex'); }
    let err;
    for (let a = 0; a <= maxRetries; a++) {
      try {
        const r = await fetchImpl(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(timeoutMs) });
        if (r.ok) return { ok: true, status: r.status, attempts: a + 1 };
        if (r.status < 500 && r.status !== 429) { const e=new Error(`webhook ${r.status}`); e.nonRetryable=true; throw e; }
        err = new Error(`webhook ${r.status}`);
      } catch (e) { if (e.nonRetryable) throw e; err = e; }
      if (a < maxRetries) await new Promise(r => setTimeout(r, 500 * 2 ** a));
    }
    throw err;
  };
}
export function shardFilters(filters = []) {
  const shards = [];
  for (const f of filters) {
    const ids = f.contractIds ?? [];
    if (ids.length <= 5) shards.push(f);
    else for (let i = 0; i < ids.length; i += 5) shards.push({ ...f, contractIds: ids.slice(i, i + 5) });
  }
  const groups = [];
  for (let i = 0; i < shards.length; i += 5) groups.push(shards.slice(i, i + 5));
  return groups.length ? groups : [[]];
}
export class RedisCheckpointStore {
  constructor(client, prefix = 'soroban-events') { this.c = client; this.p = prefix; }
  async save(key, ledger) { const k=`${this.p}:${key}`; if (this.c.eval) { try { await this.c.eval("local c=tonumber(redis.call('get',KEYS[1]) or '0'); if tonumber(ARGV[1])>c then redis.call('set',KEYS[1],ARGV[1]) end; return 1",{keys:[k],arguments:[String(ledger)]}); } catch { await this.c.eval("local c=tonumber(redis.call('get',KEYS[1]) or '0'); if tonumber(ARGV[1])>c then redis.call('set',KEYS[1],ARGV[1]) end; return 1",1,k,String(ledger)); } } else { const cur=await this.load(key); if(cur==null||ledger>cur) await this.c.set(k,String(ledger)); } }
  async resumeFrom(key = 'default', fallback = 0) { const v = await this.c.get(`${this.p}:${key}`); return v ? Number(v) : fallback; }
  async load(key = 'default') { const v = await this.c.get(`${this.p}:${key}`); return v ? Number(v) : null; }
  async clear(key = 'default') { if (this.c.del) await this.c.del(`${this.p}:${key}`); }
}
export class MongoEventStore {
  constructor(collection) { this.col = collection; }
  async put(event) { await this.col.updateOne({ _id: event.id }, { $set: event }, { upsert: true }); return event; }
  async get(id) { return this.col.findOne({ _id: id }); }
  async list({ limit = 100 } = {}) { return this.col.find({}).sort({ ledger: 1 }).limit(limit).toArray(); }
  async has(id) { return (await this.get(id)) !== null; }
  async delete(id) { await this.col.deleteOne({ _id: id }); }
  async count() { return this.col.countDocuments({}); }
  async clear() { await this.col.deleteMany({}); }
}
export function prometheusMetrics(metrics) {
  return () => { const snap=metrics.snapshot?.() ?? {}; const lines=[]; const walk=(prefix,obj)=>{ for(const [k,v] of Object.entries(obj??{})) { if(typeof v==='number') lines.push(`soroban_events_${prefix}${k} ${v}`); else if(v&&typeof v==='object') walk(prefix+k+'_',v); } }; walk('',snap); return lines.join('\n')+'\n'; };
}
export function dedupeEvents(events) {
  const seen = new Set(); return events.filter(e => !seen.has(e.id) && seen.add(e.id));
}
export function groupByContract(events) {
  const out = {}; for (const e of events) (out[e.contractId] ??= []).push(e); return out;
}
export function summarize(events) {
  return { count: events.length, contracts: new Set(events.map(e => e.contractId)).size,
    fromLedger: events[0]?.ledger ?? null, toLedger: events.at(-1)?.ledger ?? null };
}
