// Independent ground truth. Import NOTHING from the library here.
export async function rawFetch({url, filters, start, end, limit = 100}) {
  const out = new Map();
  let cursor;
  for (let i = 0; i < 20000; i++) {
    const res = await fetch(url, {method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({jsonrpc: '2.0', id: i, method: 'getEvents',
        params: {filters, pagination: {limit, ...(cursor && {cursor})},
          ...(!cursor && {startLedger: start})}})});
    const {result, error} = await res.json();
    if (error) throw new Error(error.message);
    for (const e of result.events) if (e.ledger < end) out.set(e.id, e.ledger);
    if (!result.cursor || result.cursor === cursor)
      throw new Error('cursor stalled');
    cursor = result.cursor;
    if (Number(BigInt(cursor.split('-')[0]) >> 32n) >= end) return out;
  }
  throw new Error('iteration cap');
}
