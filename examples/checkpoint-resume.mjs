// Checkpoint resume example.
//
// Streams events while saving progress to a file checkpoint. Stop it with
// Ctrl-C, run it again, and it resumes from the saved ledger instead of
// starting over — the restart behaviour a real consumer needs.
//
// Run from the repository root:
//   node examples/checkpoint-resume.mjs
//   node examples/checkpoint-resume.mjs   # resumes where it left off
//
// Optional environment variables:
//   RPC_URL         Soroban RPC endpoint (default: Stellar testnet)
//   CHECKPOINT_DIR  Directory for checkpoint files (default: ./checkpoints)
//   START_LEDGER    Fallback ledger when no checkpoint exists yet
//                   (default: latest - 100)

import {
  SorobanEventStreamer,
  FileCheckpointStore,
  CheckpointManager
} from "soroban-events";

const rpcUrl =
  process.env.RPC_URL ?? "https://soroban-testnet.stellar.org";
const checkpointDir = process.env.CHECKPOINT_DIR ?? "./checkpoints";
const consumerKey = "checkpoint-resume-example";

const streamer = new SorobanEventStreamer(rpcUrl);
const store = new FileCheckpointStore(checkpointDir);
const checkpoints = new CheckpointManager(store);

const latest = await streamer.getLatestLedger();
const fallback = process.env.START_LEDGER
  ? Number(process.env.START_LEDGER)
  : Math.max(1, latest - 100);

const existing = await checkpoints.load(consumerKey);
const resumeLedger = await checkpoints.resumeFrom(consumerKey, fallback);

console.log(`RPC: ${rpcUrl}`);
console.log(`Latest ledger: ${latest}`);
console.log(
  existing == null
    ? `No checkpoint yet — starting at ledger ${resumeLedger}.`
    : `Resuming from checkpoint at ledger ${resumeLedger}.`
);

const controller = new AbortController();
process.on("SIGINT", () => {
  console.log("\nStopping. Restart to resume from the last committed checkpoint (at-least-once: the last ledger may replay).");
  controller.abort();
});

try {
  for await (const event of streamer.stream({
    startLedger: resumeLedger,
    signal: controller.signal,
    checkpoint: checkpoints,
    checkpointKey: consumerKey
  })) {
    console.log(event.id, "ledger", event.ledger, "contract", event.contractId);
  }
} catch (error) {
  if (error?.name !== "AbortError") throw error;
}

const saved = await checkpoints.load(consumerKey);
console.log(
  saved == null
    ? "No checkpoint saved yet — it is written after the first event ledger is processed."
    : `Checkpoint saved at ledger ${saved}.`
);
