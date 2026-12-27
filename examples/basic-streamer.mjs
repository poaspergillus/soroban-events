// Basic streamer example.
//
// Fetches a small window of recent events, then streams new events until
// you press Ctrl-C.
//
// Run from the repository root:
//   node examples/basic-streamer.mjs
//
// Optional environment variables:
//   RPC_URL       Soroban RPC endpoint (default: Stellar testnet)
//   START_LEDGER  Start of the initial windowed fetch (default: latest - 100);
//               live streaming always starts at the latest ledger

import { SorobanEventStreamer } from "soroban-events";

const rpcUrl =
  process.env.RPC_URL ?? "https://soroban-testnet.stellar.org";

const streamer = new SorobanEventStreamer(rpcUrl);

const latest = await streamer.getLatestLedger();
const startLedger = process.env.START_LEDGER
  ? Number(process.env.START_LEDGER)
  : Math.max(1, latest - 100);

console.log(`RPC: ${rpcUrl}`);
console.log(`Latest ledger: ${latest}`);
console.log(`Fetching events from ledger ${startLedger} ...`);

const events = await streamer.getEventsWindowed({
  startLedger,
  endLedger: latest,
  limit: 10
});

console.log(`Fetched ${events.length} event(s) in the window.`);
for (const event of events) {
  console.log(event.id, "ledger", event.ledger, "contract", event.contractId);
}

const controller = new AbortController();
process.on("SIGINT", () => {
  console.log("\nStopping stream ...");
  controller.abort();
});

console.log("Streaming new events — press Ctrl-C to stop.");

try {
  for await (const event of streamer.stream({
    startLedger: latest + 1, // history above already covered `latest`
    signal: controller.signal
  })) {
    console.log(event.id, "ledger", event.ledger, "contract", event.contractId);
  }
} catch (error) {
  if (error?.name !== "AbortError") throw error;
}

console.log("Done.");
