// Typed event definitions: define once, get validation + named fields.
export function defineEvent(name, fields) {
  return {
    name,
    parse(event) {
      if (!event?.topics || event.topics[0] !== name) return null;
      const out = { type: name };
      fields.forEach((f, i) => { out[f] = event.topics[i + 1]; });
      out.value = event.value;
      out.ledger = event.ledger;
      out.txHash = event.txHash;
      out.contractId = event.contractId;
      return out;
    }
  };
}
export const sep41 = {
  transfer: defineEvent('transfer', ['from', 'to', 'asset']),
  mint: defineEvent('mint', ['to', 'asset']),
  burn: defineEvent('burn', ['from', 'asset']),
  approve: defineEvent('approve', ['from', 'spender', 'asset']),
};
