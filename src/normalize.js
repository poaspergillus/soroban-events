// One format for all token events (SEP-41 / SAC).
import { decodeSep41Event } from './decoder.js';
export function normalizeAssetEvent(event) {
  const d = decodeSep41Event(event);
  if (!d) return null;
  return {
    kind: d.type, from: d.from ?? null, to: d.to ?? null,
    amount: d.amount != null ? String(d.amount) : null,
    asset: d.asset ?? event.contractId,
    ...(d.toMuxedId !== undefined ? { toMuxedId: d.toMuxedId } : {}),
    ...(d.toMuxedAddress !== undefined ? { toMuxedAddress: d.toMuxedAddress } : {}),
    ledger: event.ledger, txHash: event.txHash, contractId: event.contractId,
  };
}
