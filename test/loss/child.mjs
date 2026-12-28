import {appendFileSync} from 'node:fs';
const cfg = JSON.parse(process.env.CFG);
const {run} = await import(`./adapters/${cfg.adapter}.mjs`);
const [point, n] = (cfg.killAt || ':0').split(':');
let count = 0;
const hit = p => {
  if (p === point && ++count === Number(n)) process.kill(process.pid, 'SIGKILL');
};
const onEvent = e => {
  hit('inHandler');
  appendFileSync(cfg.log, e.id + '\n');
  hit('afterHandler');
};
await run({...cfg, onEvent, hit});
process.exit(0);
