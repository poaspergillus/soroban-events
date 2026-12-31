import { StrKey, encodeMuxedContractAddress, scValToNative } from '@stellar/stellar-sdk';

const DEFAULT_MAX_DEPTH = 50;

export class ScValDepthError extends Error {
  constructor(maxDepth) {
    super(`ScVal nesting exceeds maximum depth of ${maxDepth}`);
    this.name = "ScValDepthError";
  }
}

export function unwrapScVal(scVal, options = {}) {
  if (scVal == null) return null;

  const maxDepth = options.maxDepth ?? DEFAULT_MAX_DEPTH;

  // Accept values that are already native JavaScript values.
  // This makes the helper safe to use both with Stellar ScVal
  // objects and with normalized data flowing through pipelines.
  if (
    typeof scVal !== 'object' ||
    scVal instanceof Uint8Array ||
    (typeof Buffer !== 'undefined' && Buffer.isBuffer(scVal)) ||
    Array.isArray(scVal) ||
    scVal instanceof Map
  ) {
    return normalizeNative(scVal, 0, maxDepth, options.bigintAsString !== false);
  }

  try {
    return normalizeNative(
      scValToNative(scVal),
      0,
      maxDepth,
      options.bigintAsString !== false
    );
  } catch (error) {
    if (error instanceof ScValDepthError) throw error;
    if (options.strict) throw error; return parseScValDirect(scVal);
  }
}

function normalizeNative(value, depth, maxDepth, bigintAsString = true) {
  if (depth > maxDepth) {
    throw new ScValDepthError(maxDepth);
  }

  if (value === null || value === undefined) return null;

  if (typeof value === 'bigint') return bigintAsString ? value.toString() : value;

  if (value instanceof Uint8Array) {
    return [...value].map(b=>b.toString(16).padStart(2,'0')).join('');
  }

  if (Array.isArray(value)) {
    return value.map(v => normalizeNative(v, depth + 1, maxDepth, bigintAsString));
  }

  if (value instanceof Map) {
    return new Map(
      [...value.entries()].map(([k, v]) => [
        normalizeNative(k, depth + 1, maxDepth, bigintAsString),
        normalizeNative(v, depth + 1, maxDepth, bigintAsString)
      ])
    );
  }

  if (typeof value === 'object') {
    const result = Object.create(null);

    for (const [key, val] of Object.entries(value)) {
      result[key] = normalizeNative(val, depth + 1, maxDepth, bigintAsString);
    }

    return result;
  }

  return value;
}

function parseScValDirect(scVal) {
  try {
    if (!scVal?.switch) return null;

    const name = scVal.switch().name;

    switch (name) {
      case 'scvVoid': return null;
      case 'scvBool': return scVal.b();
      case 'scvU32': return scVal.u32();
      case 'scvI32': return scVal.i32();
      case 'scvU64': return scVal.u64().toString();
      case 'scvI64': return scVal.i64().toString();
      case 'scvU128': return scVal.u128().toString();
      case 'scvI128': return scVal.i128().toString();
      case 'scvU256': return scVal.u256().toString();
      case 'scvI256': return scVal.i256().toString();
      case 'scvSymbol': return scVal.sym().toString();
      case 'scvString': return scVal.str().toString();
      case 'scvBytes':
        return Buffer.from(
          scVal.bytes?.() ?? scVal.bin?.() ?? []
        ).toString('hex');
      case 'scvAddress':
        return scVal.address().toString();
      default:
        return `[Unresolved ScVal: ${name}]`;
    }
  } catch (error) {
    return `[ScVal decode error: ${error.message}]`;
  }
}

function normalizeContractId(value) {
  if (value == null || typeof value === 'string') return value;

  if (typeof value.toString === 'function') {
    try {
      const text = value.toString();

      if (
        text &&
        text !== '[object Object]' &&
        !/^\[object Object\]$/.test(text)
      ) {
        return text;
      }
    } catch {
      return value;
    }
  }

  return value;
}

export function decodeEvent(rawEvent, options = {}) {
  if (!rawEvent || typeof rawEvent !== 'object') return null;
  const rawTopics =
    rawEvent.topic ??
    rawEvent.topics ??
    [];

  const topics = Array.isArray(rawTopics)
    ? rawTopics.map(topic => {
        try {
          return unwrapScVal(topic, options);
        } catch (e) {
          if (options.strict) throw e;
          return topic;
        }
      })
    : [];

  let value = null;

  if (rawEvent.value != null) {
    try {
      value = unwrapScVal(rawEvent.value, options);
    } catch (e) {
      if (options.strict) throw e;
      value = rawEvent.value;
    }
  }

  return {
    id: rawEvent.id,
    type: rawEvent.type,
    ledger: rawEvent.ledger,
    ledgerClosedAt: rawEvent.ledgerClosedAt,
    contractId: normalizeContractId(rawEvent.contractId),
    transactionIndex: rawEvent.transactionIndex,
    operationIndex: rawEvent.operationIndex,
    txHash:
      rawEvent.txHash ??
      rawEvent.transactionHash,
    topics,
    value,
    inSuccessfulContractCall:
      rawEvent.inSuccessfulContractCall ?? true
  };
}

const SEP41_EVENT_TYPES = new Set([
  'transfer',
  'mint',
  'burn',
  'clawback',
  'approve'
]);

function asAmountString(value) {
  if (typeof value === 'bigint') return bigintAsString ? value.toString() : value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'string' && value !== '') return value;
  return null;
}

function readMapLike(value) {
  if (value instanceof Map) {
    return (key) => (value.has(key) ? value.get(key) : undefined);
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return (key) => Object.prototype.hasOwnProperty.call(value, key) ? value[key] : undefined;
  }
  return null;
}

const MAX_UINT64 = (1n << 64n) - 1n;

function isValidUint64String(value) {
  return typeof value === 'string' && /^[0-9]+$/.test(value) && BigInt(value) <= MAX_UINT64;
}

function decodeMuxedContract(value) {
  if (typeof value !== 'string' || !value.startsWith('W')) return null;
  if (!StrKey.isValidMuxedContract(value)) return null;
  const raw = StrKey.decodeMuxedContract(value);
  if (raw.byteLength !== 40) return null;
  const contractId = StrKey.encodeContract(raw.subarray(0, 32));
  const id = new DataView(raw.buffer, raw.byteOffset + 32, 8).getBigUint64(0, false).toString();
  return { contractId, id };
}

function resolveMuxedDestination(to, explicitMuxedId) {
  const muxedTo = decodeMuxedContract(to);
  if (muxedTo) {
    return {
      toMuxedId: explicitMuxedId !== undefined ? explicitMuxedId : muxedTo.id,
      toMuxedAddress: to
    };
  }

  const out = {};
  if (explicitMuxedId !== undefined) {
    out.toMuxedId = explicitMuxedId;
    if (typeof to === 'string' && to.startsWith('C') && StrKey.isValidContract(to) && isValidUint64String(explicitMuxedId)) {
      out.toMuxedAddress = encodeMuxedContractAddress(to, BigInt(explicitMuxedId).toString());
    }
  }
  return out;
}

function normalizeMuxedId(value) {
  if (value == null) return undefined;
  if (typeof value === 'bigint') return bigintAsString ? value.toString() : value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'string') return value;
  if (value instanceof Uint8Array) {
    return [...value].map(b=>b.toString(16).padStart(2,'0')).join('');
  }
  return undefined;
}

function decodeSep41Amount(value) {
  const direct = asAmountString(value);
  if (direct != null) {
    return { amount: direct };
  }

  const get = readMapLike(value);
  if (get) {
    const amount = asAmountString(get('amount'));
    if (amount != null) {
      const result = { amount };
      const toMuxedId = normalizeMuxedId(get('to_muxed_id'));
      if (toMuxedId !== undefined) result.toMuxedId = toMuxedId;
      return result;
    }
  }

  if (Array.isArray(value) && value.length > 0) {
    // Defensive: some implementations may wrap amount in a single-element vector.
    const amount = asAmountString(value[0]);
    if (amount != null) return { amount };
  }

  return null;
}

function decodeSep41ApproveData(value) {
  if (Array.isArray(value)) {
    const amount = asAmountString(value[0]);
    const liveUntilRaw = value[1];
    const liveUntilLedger =
      typeof liveUntilRaw === 'number'
        ? liveUntilRaw
        : (typeof liveUntilRaw === 'string' && liveUntilRaw !== '' ? Number(liveUntilRaw) : null);
    if (amount != null && Number.isInteger(liveUntilLedger)) {
      return { amount, liveUntilLedger };
    }
    return null;
  }

  const get = readMapLike(value);
  if (get) {
    const amount = asAmountString(get('amount'));
    const liveUntilRaw = get('live_until_ledger');
    const liveUntilLedger =
      typeof liveUntilRaw === 'number'
        ? liveUntilRaw
        : (typeof liveUntilRaw === 'string' && liveUntilRaw !== '' ? Number(liveUntilRaw) : null);
    if (amount != null && Number.isInteger(liveUntilLedger)) {
      return { amount, liveUntilLedger };
    }
  }

  return null;
}

function asTopicString(value) {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  return null;
}

/**
 * Decodes a SEP-41 token event (transfer/mint/burn/clawback/approve) into a
 * typed object. Accepts a decoded event (from decodeEvent) or a raw event-like
 * object with `topics`/`topic` and `value`.
 *
 * Returns null when the event is not a recognized SEP-41 token event.
 */
export function decodeSep41Event(event, options = {}) {
  if (!event || typeof event !== 'object') return null;
  if (options.contractIds && !options.contractIds.includes(event.contractId)) return null;

  const decoded = (Array.isArray(event.topics) && Object.prototype.hasOwnProperty.call(event, 'value'))
    ? event
    : decodeEvent(event, options);
  if (!decoded || !Array.isArray(decoded.topics) || decoded.topics.length === 0) {
    return null;
  }

  const type = asTopicString(decoded.topics[0]);
  if (!type || !SEP41_EVENT_TYPES.has(type)) return null;

  const topic = (index) => asTopicString(decoded.topics[index]);

  switch (type) {
    case 'transfer': {
      const from = topic(1);
      const to = topic(2);
      const amountData = decodeSep41Amount(decoded.value);
      if (!from || !to || !amountData) return null;
      return {
        standard: 'sep41',
        type: 'transfer',
        from,
        to,
        amount: amountData.amount,
        ...resolveMuxedDestination(to, amountData.toMuxedId)
      };
    }
    case 'mint': {
      const to = topic(1);
      const amountData = decodeSep41Amount(decoded.value);
      if (!to || !amountData) return null;
      return {
        standard: 'sep41',
        type: 'mint',
        to,
        amount: amountData.amount,
        ...resolveMuxedDestination(to, amountData.toMuxedId)
      };
    }
    case 'burn': {
      const from = topic(1);
      const amountData = decodeSep41Amount(decoded.value);
      if (!from || !amountData) return null;
      return {
        standard: 'sep41',
        type: 'burn',
        from,
        amount: amountData.amount
      };
    }
    case 'clawback': {
      const from = topic(1);
      const amountData = decodeSep41Amount(decoded.value);
      if (!from || !amountData) return null;
      return {
        standard: 'sep41',
        type: 'clawback',
        from,
        amount: amountData.amount
      };
    }
    case 'approve': {
      const from = topic(1);
      const spender = topic(2);
      const approveData = decodeSep41ApproveData(decoded.value);
      if (!from || !spender || !approveData) return null;
      return {
        standard: 'sep41',
        type: 'approve',
        from,
        spender,
        amount: approveData.amount,
        liveUntilLedger: approveData.liveUntilLedger
      };
    }
    default:
      return null;
  }
}


// SEP-50 v0.2.0 metadata events (draft standard)
export function decodeSep50Event(event, options = {}) {
  if (!event || typeof event !== 'object') return null;
  if (options.contractIds && !options.contractIds.includes(event.contractId)) return null;
  const decoded = (Array.isArray(event.topics) && Object.prototype.hasOwnProperty.call(event, 'value'))
    ? event : decodeEvent(event, options);
  if (!decoded?.topics?.length) return null;
  const type = asTopicString(decoded.topics[0]);
  if (type === 'metadata') {
    return { standard: 'sep50', type, tokenId: decoded.value };
  }
  if (type === 'batch_metadata') {
    const v = decoded.value;
    const get = (k) => v instanceof Map ? v.get(k) : v?.[k];
    const fromTokenId = get('from_token_id');
    const toTokenId = get('to_token_id');
    if (fromTokenId === undefined || toTokenId === undefined) return null;
    return { standard: 'sep50', type, fromTokenId, toTokenId };
  }
  return null;
}
