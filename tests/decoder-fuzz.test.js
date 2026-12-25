import test from 'node:test';
import assert from 'node:assert/strict';

import { xdr } from '@stellar/stellar-sdk';
import {
  decodeEvent,
  unwrapScVal,
  ScValDepthError
} from '../src/index.js';

const DEFAULT_SEED = 0x50a0ba17;

function createRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng, min, maxInclusive) {
  return min + Math.floor(rng() * (maxInclusive - min + 1));
}

function randomBytes(rng, len) {
  const buf = Buffer.alloc(len);
  for (let i = 0; i < len; i++) {
    buf[i] = randInt(rng, 0, 255);
  }
  return buf;
}

function randomAscii(rng, maxLen = 12) {
  const len = randInt(rng, 0, maxLen);
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[randInt(rng, 0, chars.length - 1)];
  }
  return out;
}

function randomBigIntUnsigned(rng, bits) {
  let val = 0n;
  for (let i = 0; i < bits; i += 32) {
    const chunkBits = Math.min(32, bits - i);
    const max = chunkBits === 32 ? 0xffffffff : (1 << chunkBits) - 1;
    val = (val << BigInt(chunkBits)) | BigInt(Math.floor(rng() * (max + 1)));
  }
  return val;
}

function makeScValU128(value) {
  const mask64 = (1n << 64n) - 1n;
  return xdr.ScVal.scvU128(new xdr.Uint128Parts({
    hi: xdr.Uint64.fromString((value >> 64n).toString()),
    lo: xdr.Uint64.fromString((value & mask64).toString())
  }));
}

function makeScValI128(value) {
  const unsigned = BigInt.asUintN(128, value);
  const mask64 = (1n << 64n) - 1n;
  const hiUnsigned = unsigned >> 64n;
  const hiSigned = BigInt.asIntN(64, hiUnsigned);
  return xdr.ScVal.scvI128(new xdr.Int128Parts({
    hi: xdr.Int64.fromString(hiSigned.toString()),
    lo: xdr.Uint64.fromString((unsigned & mask64).toString())
  }));
}

function makeScValU256(value) {
  const mask64 = (1n << 64n) - 1n;
  return xdr.ScVal.scvU256(new xdr.Uint256Parts({
    hiHi: xdr.Uint64.fromString(((value >> 192n) & mask64).toString()),
    hiLo: xdr.Uint64.fromString(((value >> 128n) & mask64).toString()),
    loHi: xdr.Uint64.fromString(((value >> 64n) & mask64).toString()),
    loLo: xdr.Uint64.fromString((value & mask64).toString())
  }));
}

function makeScValI256(value) {
  const unsigned = BigInt.asUintN(256, value);
  const mask64 = (1n << 64n) - 1n;
  const hiHiSigned = BigInt.asIntN(64, (unsigned >> 192n) & mask64);
  return xdr.ScVal.scvI256(new xdr.Int256Parts({
    hiHi: xdr.Int64.fromString(hiHiSigned.toString()),
    hiLo: xdr.Uint64.fromString(((unsigned >> 128n) & mask64).toString()),
    loHi: xdr.Uint64.fromString(((unsigned >> 64n) & mask64).toString()),
    loLo: xdr.Uint64.fromString((unsigned & mask64).toString())
  }));
}

function generateScVal(rng, depth, maxGenDepth) {
  const leafKinds = 11;
  const kind = depth >= maxGenDepth
    ? randInt(rng, 0, leafKinds - 1)
    : randInt(rng, 0, leafKinds + 1);

  switch (kind) {
    case 0:
      return xdr.ScVal.scvVoid();
    case 1:
      return xdr.ScVal.scvBool(rng() < 0.5);
    case 2:
      return xdr.ScVal.scvU32(randInt(rng, 0, 0xffffffff));
    case 3:
      return xdr.ScVal.scvI32(randInt(rng, -2147483648, 2147483647));
    case 4:
      return xdr.ScVal.scvU64(xdr.Uint64.fromString(randomBigIntUnsigned(rng, 64).toString()));
    case 5: {
      const signed = BigInt.asIntN(64, randomBigIntUnsigned(rng, 64));
      return xdr.ScVal.scvI64(xdr.Int64.fromString(signed.toString()));
    }
    case 6:
      return makeScValU128(randomBigIntUnsigned(rng, 128));
    case 7:
      return makeScValI128(BigInt.asIntN(128, randomBigIntUnsigned(rng, 128)));
    case 8:
      return xdr.ScVal.scvSymbol(randomAscii(rng, 10) || 'sym');
    case 9:
      return xdr.ScVal.scvString(randomAscii(rng, 16));
    case 10:
      return xdr.ScVal.scvBytes(randomBytes(rng, randInt(rng, 0, 12)));
    case 11: {
      const count = randInt(rng, 0, 4);
      const items = [];
      for (let i = 0; i < count; i++) {
        items.push(generateScVal(rng, depth + 1, maxGenDepth));
      }
      return xdr.ScVal.scvVec(items);
    }
    default: {
      const count = randInt(rng, 0, 3);
      const entries = [];
      const seen = new Set();
      for (let i = 0; i < count; i++) {
        const keyName = `k${randInt(rng, 0, 20)}`;
        if (seen.has(keyName)) continue;
        seen.add(keyName);
        entries.push(new xdr.ScMapEntry({
          key: xdr.ScVal.scvSymbol(keyName),
          val: generateScVal(rng, depth + 1, maxGenDepth)
        }));
      }
      return xdr.ScVal.scvMap(entries);
    }
  }
}

function makeMalformedCandidate(rng, index) {
  const variants = [
    () => null,
    () => undefined,
    () => NaN,
    () => Infinity,
    () => -Infinity,
    () => '',
    () => 'not-xdr',
    () => 0,
    () => 12345,
    () => true,
    () => BigInt(index),
    () => Symbol('bad'),
    () => randomBytes(rng, randInt(rng, 0, 8)),
    () => new Uint8Array(randInt(rng, 0, 6)),
    () => ({}),
    () => [],
    () => ({ switch: null }),
    () => ({ switch: () => null }),
    () => ({ switch: () => ({ name: 'scvUnknownVariant' }) }),
    () => ({ switch: () => { throw new Error('broken switch'); } }),
    () => ({ switch: () => ({ name: 'scvU64' }), u64: () => { throw new Error('bad u64'); } }),
    () => ({ switch: () => ({ name: 'scvBytes' }), bytes: () => { throw new Error('bad bytes'); } }),
    () => ({ switch: () => ({ name: 'scvAddress' }), address: () => { throw new Error('bad addr'); } }),
    () => ({ switch: () => ({ name: 'scvString' }) }),
    () => {
      const nested = { switch: () => ({ name: 'scvVec' }) };
      nested.vec = () => [nested];
      return nested;
    },
    () => {
      const raw = randomBytes(rng, randInt(rng, 1, 7));
      try {
        return xdr.ScVal.fromXDR(raw);
      } catch {
        return { rawXdr: raw.toString('base64') };
      }
    }
  ];

  return variants[randInt(rng, 0, variants.length - 1)]();
}

test('fuzz: seeded random ScVal trees decode to JSON-serializable values', () => {
  const seed = DEFAULT_SEED;
  const rng = createRng(seed);

  for (let i = 0; i < 150; i++) {
    const scVal = generateScVal(rng, 0, 4);
    const decoded = unwrapScVal(scVal, { maxDepth: 10 });
    assert.doesNotThrow(
      () => JSON.stringify(decoded),
      `seed=${seed} case=${i} produced non-JSON-serializable value`
    );

    const event = decodeEvent({
      id: `fuzz-${i}`,
      type: 'contract',
      ledger: i,
      contractId: 'C_TEST',
      topic: [scVal],
      value: scVal
    }, { maxDepth: 10 });

    assert.doesNotThrow(
      () => JSON.stringify(event),
      `seed=${seed} case=${i} event was not JSON-serializable`
    );
  }
});

test('fuzz: big integers (u64, i64, u128, i128, u256, i256) round-trip without precision loss', () => {
  const seed = DEFAULT_SEED + 1;
  const rng = createRng(seed);

  const boundaryCases = [
    ['u64 max', () => xdr.ScVal.scvU64(xdr.Uint64.fromString('18446744073709551615')), '18446744073709551615'],
    ['i64 min', () => xdr.ScVal.scvI64(xdr.Int64.fromString('-9223372036854775808')), '-9223372036854775808'],
    ['i64 max', () => xdr.ScVal.scvI64(xdr.Int64.fromString('9223372036854775807')), '9223372036854775807'],
    ['u128 max', () => makeScValU128((1n << 128n) - 1n), ((1n << 128n) - 1n).toString()],
    ['i128 min', () => makeScValI128(-(1n << 127n)), (-(1n << 127n)).toString()],
    ['i128 max', () => makeScValI128((1n << 127n) - 1n), ((1n << 127n) - 1n).toString()],
    ['u256 max', () => makeScValU256((1n << 256n) - 1n), ((1n << 256n) - 1n).toString()],
    ['i256 min', () => makeScValI256(-(1n << 255n)), (-(1n << 255n)).toString()],
    ['i256 max', () => makeScValI256((1n << 255n) - 1n), ((1n << 255n) - 1n).toString()]
  ];

  for (const [label, build, expected] of boundaryCases) {
    assert.equal(unwrapScVal(build()), expected, `seed=${seed} boundary=${label}`);
  }

  for (let i = 0; i < 60; i++) {
    const u64 = randomBigIntUnsigned(rng, 64);
    const i64 = BigInt.asIntN(64, randomBigIntUnsigned(rng, 64));
    const u128 = randomBigIntUnsigned(rng, 128);
    const i128 = BigInt.asIntN(128, randomBigIntUnsigned(rng, 128));
    const u256 = randomBigIntUnsigned(rng, 256);
    const i256 = BigInt.asIntN(256, randomBigIntUnsigned(rng, 256));

    assert.equal(
      unwrapScVal(xdr.ScVal.scvU64(xdr.Uint64.fromString(u64.toString()))),
      u64.toString(),
      `seed=${seed} case=${i} u64`
    );
    assert.equal(
      unwrapScVal(xdr.ScVal.scvI64(xdr.Int64.fromString(i64.toString()))),
      i64.toString(),
      `seed=${seed} case=${i} i64`
    );
    assert.equal(unwrapScVal(makeScValU128(u128)), u128.toString(), `seed=${seed} case=${i} u128`);
    assert.equal(unwrapScVal(makeScValI128(i128)), i128.toString(), `seed=${seed} case=${i} i128`);
    assert.equal(unwrapScVal(makeScValU256(u256)), u256.toString(), `seed=${seed} case=${i} u256`);
    assert.equal(unwrapScVal(makeScValI256(i256)), i256.toString(), `seed=${seed} case=${i} i256`);
  }
});

test('fuzz: decodeEvent never throws on malformed raw events or hostile ScVals', () => {
  const seed = DEFAULT_SEED + 2;
  const rng = createRng(seed);

  const nonObjectEvents = [null, undefined, false, true, 0, 42, NaN, 'event', Symbol('e'), () => {}];
  for (const raw of nonObjectEvents) {
    assert.equal(decodeEvent(raw), null, `seed=${seed} non-object should return null`);
  }

  for (let i = 0; i < 200; i++) {
    const topicCount = randInt(rng, 0, 4);
    const topics = [];
    for (let j = 0; j < topicCount; j++) {
      topics.push(makeMalformedCandidate(rng, i * 10 + j));
    }

    const contractIdChoice = randInt(rng, 0, 4);
    const contractId = contractIdChoice === 0
      ? 'C123'
      : contractIdChoice === 1
        ? null
        : contractIdChoice === 2
          ? { toString() { throw new Error('hostile toString'); } }
          : contractIdChoice === 3
            ? { toString() { return 'C_CUSTOM'; } }
            : 12345;

    const rawEvent = {
      id: `malformed-${i}`,
      type: rng() < 0.5 ? 'contract' : undefined,
      ledger: rng() < 0.5 ? i : 'bad-ledger',
      contractId,
      [rng() < 0.5 ? 'topic' : 'topics']: rng() < 0.85 ? topics : makeMalformedCandidate(rng, i),
      value: makeMalformedCandidate(rng, i + 1000)
    };

    const decoded = assert.doesNotThrow(
      () => decodeEvent(rawEvent, { maxDepth: randInt(rng, 0, 4) }),
      `seed=${seed} case=${i} decodeEvent threw`
    );
    void decoded;
  }
});

test('fuzz: depth limits are enforced for nested ScVals, native containers, and fallback path', () => {
  const seed = DEFAULT_SEED + 3;
  const rng = createRng(seed);

  for (let i = 0; i < 40; i++) {
    const maxDepth = randInt(rng, 0, 6);
    const nesting = maxDepth + randInt(rng, 1, 4);

    let scVal = xdr.ScVal.scvSymbol('leaf');
    let rawArr = 'leaf';
    let rawObj = 'leaf';
    let rawMap = 'leaf';
    for (let d = 0; d < nesting; d++) {
      scVal = rng() < 0.5
        ? xdr.ScVal.scvVec([scVal])
        : xdr.ScVal.scvMap([new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('n'), val: scVal })]);
      rawArr = [rawArr];
      rawObj = { child: rawObj };
      rawMap = new Map([['child', rawMap]]);
    }

    assert.throws(
      () => unwrapScVal(scVal, { maxDepth }),
      ScValDepthError,
      `seed=${seed} case=${i} scVal maxDepth=${maxDepth} nesting=${nesting}`
    );
    assert.throws(
      () => unwrapScVal(rawArr, { maxDepth }),
      ScValDepthError,
      `seed=${seed} case=${i} rawArr maxDepth=${maxDepth} nesting=${nesting}`
    );
    assert.throws(
      () => unwrapScVal(rawMap, { maxDepth }),
      ScValDepthError,
      `seed=${seed} case=${i} rawMap maxDepth=${maxDepth} nesting=${nesting}`
    );

    // Fallback path: fake ScVal that fails scValToNative and nests deeply
    let fakeNested = { switch: () => ({ name: 'scvSymbol' }), sym: () => { throw new Error('bad leaf'); } };
    for (let d = 0; d < nesting; d++) {
      const inner = fakeNested;
      fakeNested = { switch: () => ({ name: 'scvVec' }), vec: () => [inner] };
    }
    const fallbackOut = unwrapScVal(fakeNested, { maxDepth });
    assert.equal(fallbackOut, null, `seed=${seed} case=${i} fallback should terminate safely without recursing`);

    const throwingFake = {
      switch: () => ({ name: 'scvVec' }),
      get value() { throw new Error('boom'); }
    };
    assert.equal(
      unwrapScVal(throwingFake, { maxDepth }),
      '[Unresolved ScVal: scvVec]',
      `seed=${seed} case=${i} throwing ScVal falls back to unresolved marker`
    );

    // decodeEvent must still not throw when depth limit is exceeded
    const decoded = decodeEvent({ id: `depth-${i}`, topic: [scVal], value: scVal }, { maxDepth });
    assert.equal(decoded.value, scVal, `seed=${seed} case=${i} decodeEvent keeps raw value on depth error`);
  }
});

test('documented exception: native Map values are preserved as Map instances', () => {
  const input = new Map([['amount', 100n]]);
  const out = unwrapScVal(input);
  assert.ok(out instanceof Map);
  assert.equal(out.get('amount'), '100');
});
