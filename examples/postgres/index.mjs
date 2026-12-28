// Experimental example. Events and checkpoint commit in one transaction
// per event via putWithCheckpoint. Checkpoint stays at the event ledger,
// so restart replays that ledger and dedupe by event id prevents duplicates.
// Advancing to ledger + 1 per event could skip later events in same ledger.
import pg from 'pg';
import {SorobanEventStreamer, PostgresEventStore} from 'soroban-events';
const pool = new pg.Pool({connectionString: process.env.DATABASE_URL});
const store = new PostgresEventStore(pool);
await store.init();
const streamer = new SorobanEventStreamer(process.env.RPC_URL ?? 'https://soroban-testnet.stellar.org');
const start = process.env.START_LEDGER ? Number(process.env.START_LEDGER) : await store.resumeFrom('example', await streamer.getLatestLedger() - 100);
const ctl = new AbortController();
process.on('SIGINT', () => ctl.abort());
await streamer.consume({
  startLedger: start, signal: ctl.signal,
  onEvent: async e => { await store.putWithCheckpoint(e, e.ledger, 'example'); console.log(e.id, e.ledger); }
});
await pool.end();
