// Soroban Event Doctor + SEP-41 Monitor — Stellar Hacks: Full Orbit demo
// Built during hackathon window (Dec 2026) on top of soroban-events library.
import { SorobanEventStreamer, decodeSep41Event } from "soroban-events";
const rpc = process.env.RPC_URL ?? "https://soroban-testnet.stellar.org";
const streamer = new SorobanEventStreamer(rpc);
const latest = await streamer.getLatestLedger();
console.log("RPC:", rpc, "\nLatest ledger:", latest);
const report = await streamer.doctor({ checkpointLedger: latest - 1000 });
console.log("\n=== Doctor report (checkpoint 1000 ledgers behind) ===");
console.log(JSON.stringify(report, null, 2));
const events = await streamer.getEventsWindowed({ startLedger: latest - 200, endLedger: latest, limit: 100 });
console.log(`\n=== Scanned 200 ledgers: ${events.length} events ===`);
let sep41 = 0;
for (const e of events) { const d = decodeSep41Event(e); if (d) { sep41++; console.log(d.type, d.from ?? "", "->", d.to ?? "", d.amount ?? "", "ledger", e.ledger, "tx", e.txHash ?? e.transactionHash ?? ""); } }
console.log(`SEP-41 token events decoded: ${sep41}`);
