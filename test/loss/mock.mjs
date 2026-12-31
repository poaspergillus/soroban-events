import http from 'node:http';
export const rng = a => () => {
  a = (a + 0x6D2B79F5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const id = (l, i) =>
  `${String(BigInt(l) << 32n).padStart(19, '0')}-${String(i).padStart(10, '0')}`;
export const START = 1000, END = 3000, LATEST = 3050;

export function fixtures(seed) {
  const r = rng(seed), out = [];
  for (let l = START; l < LATEST; l++) {
    if (l >= 1500 && l < 1800) continue;          // quiet stretch: empty pages
    const n = r() < 0.05 ? 25 : Math.floor(r() * 2); // some dense ledgers
    for (let i = 0; i < n; i++) out.push({
      id: id(l, i), type: 'contract', ledger: l, contractId: 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC',
      txHash: `tx${l}`, topic: ['AAAADwAAAAh0cmFuc2Zlcg=='],
      value: 'AAAAAwAAAAE='
    });
  }
  return out;
}

export async function startMock(seed, faultRate = 0.5) {
  const events = fixtures(seed), r = rng(seed + 1), stats = {faults: 0};
  const server = http.createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    const {id: rid, method, params = {}} = JSON.parse(body);
    const send = x => res.end(JSON.stringify({jsonrpc: '2.0', id: rid, ...x}));
    if (req.url !== '/clean' && r() < faultRate) {
      stats.faults++;
      const k = Math.floor(r() * 3);
      if (k === 0) { res.statusCode = 500; return res.end('err'); }
      if (k === 1) { res.statusCode = 429; return res.end('slow down'); }
      if (k === 2) return req.socket.destroy();
      if (k === 3) return res.end('{"jsonrpc":"2.0","res');
      return send({error: {code: -32603, message: 'injected'}});
    }
    if (method === 'getHealth') return send({result:
      {status: 'healthy', oldestLedger: START, latestLedger: LATEST}});
    if (method === 'getLatestLedger') return send({result: {id:'mock',protocolVersion:30,sequence:LATEST,closeTime:'0'}});
    const {cursor} = params.pagination ?? {};
    const limit = params.pagination?.limit ?? 100;
    const from = cursor ? Number(BigInt(cursor.split('-')[0]) >> 32n)
      : params.startLedger;
    const to = LATEST;
    let page = events.filter(e =>
      e.ledger >= from && e.ledger < to && (!cursor || e.id > cursor));
    let next = id(to - 1, 9999999999);
    if (page.length > limit) { page = page.slice(0, limit); next = page.at(-1).id; }
    send({result: {events: page, cursor: next, latestLedger: LATEST}});
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  return {url: `http://127.0.0.1:${server.address().port}`, stats,
    close: () => server.close()};
}
