import {readFileSync} from 'node:fs';
import path from 'node:path';
const lib = await import(process.env.LIB ?? '../../../src/index.js');
export const checkpointLedger = dir => {
  try { return JSON.parse(readFileSync(path.join(dir,'loss.json'),'utf8')).ledger; }
  catch(e){ if(e.code==='ENOENT') return 0; throw e; }
};
export async function run({url,start,end,ckpt,onEvent,hit}) {
  const store = new lib.FileCheckpointStore(ckpt);
  const origSave = store.save.bind(store);
  store.save = async (...a)=>{ hit('beforeCheckpoint'); const r=await origSave(...a); hit('afterCheckpoint'); return r; };
  const checkpoints = new lib.CheckpointManager(store);
  const existing = await checkpoints.load('loss');
  const streamer = new lib.SorobanEventStreamer(url,{serverOptions:{allowHttp:true},pollInterval:10,retryBaseMs:5,retryMaxMs:50,circuitBreakerThreshold:100,maxRetries:20});
  const ctl = new AbortController();
  await streamer.consume({
    ...(existing==null?{startLedger:start}:{}),
    filters:[], signal:ctl.signal, checkpoint:checkpoints, checkpointKey:'loss',
    onEvent: async e=>{ if(e.ledger>=end){ctl.abort(); return;} onEvent(e); }
  });
}
