// usage: node run.mjs toy|soroban [seed]
import {spawn} from 'node:child_process';
import {mkdtempSync, readFileSync, existsSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {startMock, rng, START, END} from './mock.mjs';
import {rawFetch} from './raw.mjs';

const adapter = process.argv[2] ?? 'toy';
const seed = Number(process.argv[3] ?? 1);
const mod = await import(`./adapters/${adapter}.mjs`);
const mock = await startMock(seed);
const dir = mkdtempSync(`${tmpdir()}/loss-`);
const log = `${dir}/log`, ckpt = `${dir}/ckpt.json`;
const expected = await rawFetch({url: `${mock.url}/clean`, filters: [],
  start: START, end: END});
const delivered = () => existsSync(log)
  ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : [];
const r = rng(seed + 2);
let kills = 0, violations = 0, finished = false, error = null;

for (let attempt = 0; attempt < 40 && !finished; attempt++) {
  const points = ['inHandler', 'afterHandler', 'beforeCheckpoint', 'afterCheckpoint'];
  const point = points[attempt % 4];
  const n = 1 + Math.floor(r() * (point.includes('Handler') ? 60 : 3));
  const cfg = {adapter, url: mock.url, start: START, end: END, ckpt, log,
    killAt: kills < 12 ? `${point}:${n}` : ''};
  const [code, signal] = await new Promise(ok => {
    const c = spawn(process.execPath, [new URL('child.mjs', import.meta.url).pathname],
      {env: {...process.env, CFG: JSON.stringify(cfg)},
       stdio: ['ignore', 'inherit', 'inherit'], timeout: 60000});
    c.on('exit', (a, b) => ok([a, b]));
  });
  if (signal === 'SIGKILL') {
    kills++;
    if (mod.checkpointLedger) {
      const have = new Set(delivered()), upto = mod.checkpointLedger(ckpt);
      for (const [id, l] of expected) if (l < upto && !have.has(id)) violations++;
    }
  } else if (code === 0) finished = true;
  else { error = `child exit ${code} ${signal}`; break; }
}
mock.close();

const all = delivered(), got = new Set(all);
const missing = [...expected.keys()].filter(id => !got.has(id));
const unexpected = [...got].filter(id => !expected.has(id));
let status = 'PASS';
if (missing.length || unexpected.length || violations) status = 'FAIL';
else if (error || !finished || expected.size < 500 || kills < 8 || mock.stats.faults < 20)
  status = 'INCONCLUSIVE';
const report = {status, adapter, seed, expected: expected.size, received: got.size,
  missing: missing.length, unexpected: unexpected.length,
  redelivered: all.length - got.size, kills, faults: mock.stats.faults,
  invariantViolations: mod.checkpointLedger ? violations : 'not checked',
  error, missingSample: missing.slice(0, 5)};
writeFileSync(`report-${adapter}-${seed}.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report));
process.exit(status === 'PASS' ? 0 : status === 'FAIL' ? 1 : 2);
