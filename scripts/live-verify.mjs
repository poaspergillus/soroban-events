import { SorobanEventStreamer } from '../src/index.js';
const s = new SorobanEventStreamer('https://soroban-testnet.stellar.org');
const latest = await s.getLatestLedger();
const report = await s.doctor({ checkpointLedger: latest - 100 });
console.log('latest', latest, 'doctor ok', report.ok, 'lag', report.lagLedgers);
const events = await s.getEventsWindowed({ startLedger: latest - 100, endLedger: latest, limit: 10 });
console.log('events sampled', events.length);
if (!report.ok) process.exit(1);
