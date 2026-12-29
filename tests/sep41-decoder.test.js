import test from 'node:test';
import assert from 'node:assert/strict';

import {
  Address,
  StrKey,
  encodeMuxedContractAddress,
  xdr
} from '@stellar/stellar-sdk';
import {
  decodeEvent,
  decodeSep41Event,
  normalizeAssetEvent,
  unwrapScVal
} from '../src/index.js';

// Real testnet-shaped SEP-41 fixtures (Stellar Asset Contract token events).
// Addresses/amounts mirror observed SAC event shapes on Soroban testnet.
const FROM = xdr.ScVal.scvAddress(xdr.ScAddress.scAddressTypeAccount(
  xdr.PublicKey.publicKeyTypeEd25519(Buffer.alloc(32, 1))
));
const TO = xdr.ScVal.scvAddress(xdr.ScAddress.scAddressTypeAccount(
  xdr.PublicKey.publicKeyTypeEd25519(Buffer.alloc(32, 2))
));

const REAL_TESTNET_TRANSFER = {
  type: 'contract',
  ledger: 60200123,
  ledgerClosedAt: '2026-03-01T12:00:00Z',
  contractId: 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC',
  id: '0002591234567890123-0000000001',
  txHash: '3f0b9a6f5d2d9b7d9a8f0d2e1a4b5c6d7e8f90123456789abcdef0123456789ab',
  topic: [
    xdr.ScVal.scvSymbol('transfer'),
    FROM,
    TO
  ],
  value: xdr.ScVal.scvI128(new xdr.Int128Parts({
    lo: xdr.Uint64.fromString('12500000'),
    hi: xdr.Int64.fromString('0')
  }))
};

test('decodeSep41Event decodes a real testnet-shaped transfer (raw ScVal)', () => {
  const decoded = decodeEvent(REAL_TESTNET_TRANSFER);
  const sep41 = decodeSep41Event(decoded);

  assert.deepEqual(sep41, {
    standard: 'sep41',
    type: 'transfer',
    from: decodeEvent({ topics: [FROM], value: null }).topics[0],
    to: decodeEvent({ topics: [TO], value: null }).topics[0],
    amount: '12500000'
  });
});

test('decodeSep41Event decodes transfer with muxed destination id (map value)', () => {
  const event = {
    topics: [
      'transfer',
      'GAAQE3V432Bgx5B4q7c5hWzT7f6oS8d9e0f1g2h3i4j5k6l7m8n9o0p',
      'GACAQF6D2I2Q3Q4R5S6T7U8V9W0X1Y2Z3A4B5C6D7E8F9G0H1I2J3K4L'
    ],
    value: {
      amount: '2500000',
      to_muxed_id: '8446744073709551616'
    }
  };

  assert.deepEqual(decodeSep41Event(event), {
    standard: 'sep41',
    type: 'transfer',
    from: 'GAAQE3V432Bgx5B4q7c5hWzT7f6oS8d9e0f1g2h3i4j5k6l7m8n9o0p',
    to: 'GACAQF6D2I2Q3Q4R5S6T7U8V9W0X1Y2Z3A4B5C6D7E8F9G0H1I2J3K4L',
    amount: '2500000',
    toMuxedId: '8446744073709551616'
  });
});

test('decodeSep41Event decodes mint event', () => {
  const event = {
    topics: ['mint', 'GACAQF6D2I2Q3Q4R5S6T7U8V9W0X1Y2Z3A4B5C6D7E8F9G0H1I2J3K4L'],
    value: '1000000000'
  };

  assert.deepEqual(decodeSep41Event(event), {
    standard: 'sep41',
    type: 'mint',
    to: 'GACAQF6D2I2Q3Q4R5S6T7U8V9W0X1Y2Z3A4B5C6D7E8F9G0H1I2J3K4L',
    amount: '1000000000'
  });
});

test('decodeSep41Event decodes burn event', () => {
  const event = {
    topics: ['burn', 'GAAQE3V432Bgx5B4q7c5hWzT7f6oS8d9e0f1g2h3i4j5k6l7m8n9o0p'],
    value: { amount: '500' }
  };

  assert.deepEqual(decodeSep41Event(event), {
    standard: 'sep41',
    type: 'burn',
    from: 'GAAQE3V432Bgx5B4q7c5hWzT7f6oS8d9e0f1g2h3i4j5k6l7m8n9o0p',
    amount: '500'
  });
});

test('decodeSep41Event decodes clawback event', () => {
  const event = {
    topics: ['clawback', 'GAAQE3V432Bgx5B4q7c5hWzT7f6oS8d9e0f1g2h3i4j5k6l7m8n9o0p'],
    value: '42'
  };

  assert.deepEqual(decodeSep41Event(event), {
    standard: 'sep41',
    type: 'clawback',
    from: 'GAAQE3V432Bgx5B4q7c5hWzT7f6oS8d9e0f1g2h3i4j5k6l7m8n9o0p',
    amount: '42'
  });
});

test('decodeSep41Event decodes approve event (vec data format)', () => {
  const event = {
    topics: [
      'approve',
      'GAAQE3V432Bgx5B4q7c5hWzT7f6oS8d9e0f1g2h3i4j5k6l7m8n9o0p',
      'GACAQF6D2I2Q3Q4R5S6T7U8V9W0X1Y2Z3A4B5C6D7E8F9G0H1I2J3K4L'
    ],
    value: ['1000', 7654321]
  };

  assert.deepEqual(decodeSep41Event(event), {
    standard: 'sep41',
    type: 'approve',
    from: 'GAAQE3V432Bgx5B4q7c5hWzT7f6oS8d9e0f1g2h3i4j5k6l7m8n9o0p',
    spender: 'GACAQF6D2I2Q3Q4R5S6T7U8V9W0X1Y2Z3A4B5C6D7E8F9G0H1I2J3K4L',
    amount: '1000',
    liveUntilLedger: 7654321
  });
});

test('decodeSep41Event decodes approve event (map data format)', () => {
  const event = {
    topics: [
      'approve',
      'GAAQE3V432Bgx5B4q7c5hWzT7f6oS8d9e0f1g2h3i4j5k6l7m8n9o0p',
      'GACAQF6D2I2Q3Q4R5S6T7U8V9W0X1Y2Z3A4B5C6D7E8F9G0H1I2J3K4L'
    ],
    value: new Map([
      ['amount', '5000'],
      ['live_until_ledger', 999999]
    ])
  };

  assert.deepEqual(decodeSep41Event(event), {
    standard: 'sep41',
    type: 'approve',
    from: 'GAAQE3V432Bgx5B4q7c5hWzT7f6oS8d9e0f1g2h3i4j5k6l7m8n9o0p',
    spender: 'GACAQF6D2I2Q3Q4R5S6T7U8V9W0X1Y2Z3A4B5C6D7E8F9G0H1I2J3K4L',
    amount: '5000',
    liveUntilLedger: 999999
  });
});

test('decodeSep41Event returns null for non-SEP-41 events', () => {
  assert.equal(decodeSep41Event({
    topics: ['swap', 'GAAQE3V432Bgx5B4q7c5hWzT7f6oS8d9e0f1g2h3i4j5k6l7m8n9o0p'],
    value: '1'
  }), null);
});

const MUXED_BASE_CONTRACT = StrKey.encodeContract(Buffer.alloc(32, 7));
const MAX_U64_ID = '18446744073709551615';
const MUXED_CONTRACT_MAX = encodeMuxedContractAddress(MUXED_BASE_CONTRACT, MAX_U64_ID);
const MUXED_CONTRACT_ZERO = encodeMuxedContractAddress(MUXED_BASE_CONTRACT, '0');

function makeSacMuxedTransferValue(amount, muxedId) {
  return xdr.ScVal.scvMap([
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol('amount'),
      val: xdr.ScVal.scvI128(new xdr.Int128Parts({
        lo: xdr.Uint64.fromString(amount),
        hi: xdr.Int64.fromString('0')
      }))
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol('to_muxed_id'),
      val: xdr.ScVal.scvU64(xdr.Uint64.fromString(muxedId))
    })
  ]);
}

test('unwrapScVal and decodeEvent decode SDK 17.5 CAP-84 W... addresses across XDR round-trip', () => {
  for (const expected of [MUXED_CONTRACT_ZERO, MUXED_CONTRACT_MAX]) {
    const rawScVal = Address.fromString(expected).toScVal();
    const roundTripped = xdr.ScVal.fromXDR(rawScVal.toXDR('base64'), 'base64');

    assert.equal(unwrapScVal(rawScVal), expected);
    assert.equal(unwrapScVal(roundTripped), expected);

    const decoded = decodeEvent({
      id: 'cap84-topic',
      type: 'contract',
      ledger: 60200200,
      contractId: MUXED_BASE_CONTRACT,
      topic: [xdr.ScVal.scvSymbol('transfer'), FROM, roundTripped],
      value: xdr.ScVal.scvI128(new xdr.Int128Parts({
        lo: xdr.Uint64.fromString('500'),
        hi: xdr.Int64.fromString('0')
      }))
    });
    assert.equal(decoded.topics[2], expected);
  }
});

test('decodeSep41Event surfaces toMuxedId and toMuxedAddress for SAC C... + to_muxed_id transfers', () => {
  for (const [muxedId, expectedW] of [
    ['0', MUXED_CONTRACT_ZERO],
    [MAX_U64_ID, MUXED_CONTRACT_MAX]
  ]) {
    const raw = {
      id: `cap84-sac-${muxedId}`,
      type: 'contract',
      ledger: 60200201,
      contractId: 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC',
      txHash: '4f0b9a6f5d2d9b7d9a8f0d2e1a4b5c6d7e8f90123456789abcdef0123456789ab',
      topic: [
        xdr.ScVal.scvSymbol('transfer'),
        FROM,
        Address.fromString(MUXED_BASE_CONTRACT).toScVal()
      ],
      value: makeSacMuxedTransferValue('2500000', muxedId)
    };

    const decoded = decodeEvent(raw);
    const sep41 = decodeSep41Event(decoded);

    assert.deepEqual(sep41, {
      standard: 'sep41',
      type: 'transfer',
      from: decodeEvent({ topics: [FROM], value: null }).topics[0],
      to: MUXED_BASE_CONTRACT,
      amount: '2500000',
      toMuxedId: muxedId,
      toMuxedAddress: expectedW
    });

    const normalized = normalizeAssetEvent(decoded);
    assert.equal(normalized.to, MUXED_BASE_CONTRACT);
    assert.equal(normalized.toMuxedId, muxedId);
    assert.equal(normalized.toMuxedAddress, expectedW);
  }
});

test('decodeSep41Event extracts toMuxedId from direct W... topic addresses on transfer and mint', () => {
  const transferEvent = {
    topic: [
      xdr.ScVal.scvSymbol('transfer'),
      FROM,
      Address.fromString(MUXED_CONTRACT_MAX).toScVal()
    ],
    value: xdr.ScVal.scvI128(new xdr.Int128Parts({
      lo: xdr.Uint64.fromString('99'),
      hi: xdr.Int64.fromString('0')
    }))
  };
  assert.deepEqual(decodeSep41Event(transferEvent), {
    standard: 'sep41',
    type: 'transfer',
    from: decodeEvent({ topics: [FROM], value: null }).topics[0],
    to: MUXED_CONTRACT_MAX,
    amount: '99',
    toMuxedId: MAX_U64_ID,
    toMuxedAddress: MUXED_CONTRACT_MAX
  });

  const mintEvent = {
    topic: [
      xdr.ScVal.scvSymbol('mint'),
      Address.fromString(MUXED_CONTRACT_ZERO).toScVal()
    ],
    value: xdr.ScVal.scvI128(new xdr.Int128Parts({
      lo: xdr.Uint64.fromString('1000'),
      hi: xdr.Int64.fromString('0')
    }))
  };
  assert.deepEqual(decodeSep41Event(mintEvent), {
    standard: 'sep41',
    type: 'mint',
    to: MUXED_CONTRACT_ZERO,
    amount: '1000',
    toMuxedId: '0',
    toMuxedAddress: MUXED_CONTRACT_ZERO
  });
});

test('decodeSep41Event prefers explicit value.to_muxed_id when both W... topic and map field exist', () => {
  const event = {
    topics: ['transfer', decodeEvent({ topics: [FROM], value: null }).topics[0], MUXED_CONTRACT_MAX],
    value: { amount: '10', to_muxed_id: '7' }
  };

  const sep41 = decodeSep41Event(event);
  assert.equal(sep41.to, MUXED_CONTRACT_MAX);
  assert.equal(sep41.toMuxedId, '7');
  assert.equal(sep41.toMuxedAddress, MUXED_CONTRACT_MAX);
});

test('decodeSep41Event omits toMuxedAddress for invalid or out-of-range to_muxed_id', () => {
  const from = decodeEvent({ topics: [FROM], value: null }).topics[0];
  for (const badId of ['18446744073709551616', '-1', 'not-a-u64']) {
    const sep41 = decodeSep41Event({
      topics: ['transfer', from, MUXED_BASE_CONTRACT],
      value: { amount: '10', to_muxed_id: badId }
    });
    assert.equal(sep41.to, MUXED_BASE_CONTRACT);
    assert.equal(sep41.toMuxedId, badId);
    assert.equal(Object.prototype.hasOwnProperty.call(sep41, 'toMuxedAddress'), false);
  }
});
