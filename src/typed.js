// Typed event definitions: define once, get validation + named fields.
import { decodeSep41Event } from './decoder.js';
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
function sep41Helper(type) {
  return {
    name: type,
    parse(event) {
      const decoded = decodeSep41Event(event);
      if (!decoded || decoded.type !== type) return null;
      return { ...decoded, ledger: event.ledger, txHash: event.txHash, contractId: event.contractId };
    }
  };
}
export const sep41 = {
  transfer: sep41Helper('transfer'),
  mint: sep41Helper('mint'),
  burn: sep41Helper('burn'),
  clawback: sep41Helper('clawback'),
  approve: sep41Helper('approve'),
};
// From a JSON spec: { events: [{ name, topics: ['from','to'], value: 'amount' }] }
export function defineContractEvents(spec) {
  if (!spec || !Array.isArray(spec.events)) throw new TypeError('spec.events array required');
  const out = {};
  for (const e of spec.events) {
    if (!e?.name || !Array.isArray(e.topics)) throw new TypeError('event name and topics[] required');
    const base = defineEvent(e.name, e.topics);
    out[e.name] = { name: e.name, parse(event) {
      const parsed = base.parse(event);
      if (!parsed) return null;
      if (e.value) parsed[e.value] = event.value;
      return parsed;
    } };
  }
  out.parse = (event) => {
    const helper = out[event?.topics?.[0]];
    return helper ? helper.parse(event) : null;
  };
  return out;
}
