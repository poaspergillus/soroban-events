// Toy consumer that proves the harness. BROKEN=1 checkpoints before handling.
import {readFileSync, writeFileSync, renameSync} from 'node:fs';

const load = p => {
  try { return JSON.parse(readFileSync(p, 'utf8')).cursor; }
  catch (e) { if (e.code === 'ENOENT') return undefined; throw e; }
};
const ledgerOf = c => Number(BigInt(c.split('-')[0]) >> 32n);
export const checkpointLedger = p => { const c = load(p); return c ? ledgerOf(c) : 0; };

export async function run({url, start, end, ckpt, onEvent, hit}) {
  let cursor = load(ckpt);
  const save = c => {
    hit('beforeCheckpoint');
    writeFileSync(ckpt + '.tmp', JSON.stringify({cursor: c}));
    renameSync(ckpt + '.tmp', ckpt);
    hit('afterCheckpoint');
  };
  while (!cursor || ledgerOf(cursor) < end) {
    let result;
    try {
      const res = await fetch(url, {method: 'POST', body: JSON.stringify({
        jsonrpc: '2.0', id: 1, method: 'getEvents', params: {
          pagination: {limit: 50, ...(cursor && {cursor})},
          ...(!cursor && {startLedger: start})}})});
      result = (await res.json()).result;
      if (!res.ok || !result) throw new Error('rpc');
    } catch { await new Promise(ok => setTimeout(ok, 5)); continue; }
    if (process.env.BROKEN) save(result.cursor);
    for (const e of result.events) if (e.ledger < end) onEvent(e);
    if (!process.env.BROKEN) save(result.cursor);
    cursor = result.cursor;
  }
}
