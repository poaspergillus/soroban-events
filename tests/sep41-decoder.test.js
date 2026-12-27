import test from 'node:test';
import assert from 'node:assert/strict';

import { xdr } from '@stellar/stellar-sdk';
import { decodeEvent, decodeSep41Event } from '../src/index.js';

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
