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
