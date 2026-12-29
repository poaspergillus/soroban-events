# Sample ingestion review report

> **SAMPLE — not a real client report.**
>
> "ExampleCo" and the "Example Indexer" below are fictional. The system
> description, file paths, log excerpts, findings, and severities are invented
> to show the format and depth of the deliverable. This document does not
> describe any real customer, deployment, or revenue, and none of the findings
> are claims about a real system or about `soroban-events` itself. A real
> report is based only on the code, configuration, and logs the client
> provides for that engagement.

**Engagement:** Ingestion review — $400, one day, written list of loss and
recovery risks and fixes (see [support terms](support-terms.md)).
**Sample system:** ExampleCo Example Indexer (fictional)
**Sample date:** YYYY-MM-DD
**Reviewer:** [name]
**Status:** Sample / illustrative

---

## 1. Executive summary

In this fictional example, the indexer streams Soroban contract events from a
single Stellar RPC endpoint, writes decoded events to Postgres, advances a
checkpoint, and forwards selected events to a webhook receiver.

The review found five illustrative risks. Two could cause silent event loss
or duplicate side effects after an ordinary crash or retry, which is why they
are rated High. The remaining three are recovery and operability risks that
matter most during an outage or a long backfill.

| ID | Finding (fictional example) | Severity |
| --- | --- | --- |
| F-01 | Checkpoint advances before the handler transaction commits | High |
| F-02 | Handler retries are not deduplicated, so side effects can repeat | High |
| F-03 | Webhook payload serialisation drops or rejects some values | Medium |
| F-04 | Backfill loads the full range into memory before writing | Medium |
| F-05 | No gap detection if downtime exceeds RPC event retention | Medium |

No finding in this sample is a security finding. This review type is not a
security audit and is not a guarantee against data loss.

## 2. Scope

### In scope

- The event path end to end: RPC polling/fetch, pagination, decoding,
  filtering, handler execution, database writes, checkpoint storage, retries,
  and any webhook or queue handoff.
- Restart, crash, and retry behaviour: what is reprocessed, what is skipped,
  and what can be applied twice.
- Backfill and replay behaviour over a stated ledger range.
- Configuration that affects loss or recovery: start ledger, checkpoint
  location, retry limits, timeouts, batch/window sizes, and RPC endpoints.
- Logging, metrics, and alerts that would reveal a gap, a stuck checkpoint,
  or repeated handler failure.

### Inputs assumed in this sample

A real one-day review needs these from the client before the day starts.
Secrets must be redacted; the reviewer does not need private keys or
production credentials.

- Repository or relevant source files for the ingestion service.
- Configuration with secrets removed (RPC URLs may be replaced with hostnames).
- Database schema for event, checkpoint, and processed-event tables.
- A short description of the deployment: how many instances run, where the
  checkpoint lives, and what happens on deploy or restart.
- Recent logs covering a restart, an RPC error, or a handler failure, if
  available.
- The ledger range and approximate event volume the system must handle.

### Out of scope

See section 8, "What is not covered".

## 3. Method

1. **Trace the event path.** Follow one event from RPC response to durable
   storage and to any external side effect, noting every point where progress
   is recorded.
2. **Check the ordering invariant.** For each step, ask: if the process dies
   immediately after this line, on restart is the event lost, duplicated, or
   safely reprocessed? Delivery should be assumed at-least-once unless the
   client's own storage proves a stronger property for their side effects.
3. **Check retry boundaries.** Identify what a retry re-runs: a single event,
   a batch, a ledger window, or a webhook delivery, and whether repeating it
   is idempotent.
4. **Check bounds.** Look for unbounded memory, unbounded queues, missing
   timeouts, and retry loops with no ceiling or alert.
5. **Check recovery.** Confirm how a gap is detected, how far back the RPC
   source can actually serve, and what the documented replay procedure is.
6. **Reproduce where practical.** For each material finding, give steps the
   client can run in a test environment. Findings that could not be
   reproduced in the available time are marked as such, with the evidence
   that supports them.

### Severity scale

| Severity | Meaning in this report |
| --- | --- |
| High | Plausible silent event loss, or duplicate external side effects, under an ordinary crash, restart, or retry. Fix before relying on the pipeline. |
| Medium | Loss, duplication, or stalled recovery under a less common condition (long outage, large backfill, unusual payload), or a failure that would be hard to detect. |
| Low | Operability or clarity issue that could slow diagnosis or recovery but is unlikely to lose events by itself. |

Severity is about the client's system as reviewed, not about the underlying
library. The same code pattern can be High in a payments indexer and Low in
a best-effort analytics feed; a real report states the assumed impact.

## 4. Evidence table format

Every finding in a real report is tied to evidence the client can re-check.
The table below is the format used; the rows are fictional examples.

| ID | Claim | Evidence | Location (fictional) | Reproduced? | Confidence |
| --- | --- | --- | --- | --- | --- |
| F-01 | Checkpoint is written before the handler transaction commits | Code order: checkpoint save precedes `COMMIT`; crash-injection log shows ledger skipped on restart | `src/ingest.ts:142` | Yes, in test env | High |
| F-02 | Retried handler repeats a non-idempotent insert | No unique constraint on event ID; duplicate rows after forced retry | `db/schema.sql:31` | Yes, in test env | High |
| F-03 | Webhook body loses `Map` entries and throws on `BigInt` | Serialisation unit check with sample payload | `src/webhook.ts:58` | Yes, unit level | High |
| F-04 | Backfill accumulates all events before first write | Code reads full range into an array; memory grows with range size | `src/backfill.ts:77` | Partially (small range) | Medium |
| F-05 | No alert when checkpoint falls behind RPC retention | No lag metric or gap check in config; retention limit not documented | `src/config.ts:19` | No (tabletop only) | Medium |

Confidence reflects how the claim was established: reproduced in a test
environment, shown by a unit-level check, or inferred from code and
configuration only. Inferred findings say so explicitly.

## 5. Example findings

### F-01 — Checkpoint advances before the handler transaction commits

**Severity:** High (fictional example)

**What happens:** The sample code saves the new checkpoint ledger, then
commits the database transaction that stores the events for that ledger. If
the process crashes between the two, restart resumes after that ledger and
the uncommitted events are never reprocessed. The loss is silent: the
checkpoint looks healthy and no error is logged.

**Why it matters:** Any deploy, OOM kill, or host failure in that window
loses events permanently, unless a separate reconciliation job exists.

**Reproduction (test environment):**

1. Point the indexer at a test RPC endpoint or recorded fixture with a known
   event count per ledger.
2. Add a temporary fault injection: exit the process immediately after the
   checkpoint write and before the transaction commit.
3. Restart the indexer and let it catch up.
4. Compare stored event IDs against the fixture. Expected in the faulty
   version: events from the interrupted ledger are missing, with no error.

**Fix:** Record progress only after the work it describes is durable. Either
commit events and checkpoint in one database transaction, or write the
checkpoint after the handler transaction commits and accept reprocessing on
restart (which F-02 must make safe). Add a regression test using the fault
injection above.

**Verification:** Repeat the reproduction; after restart, every fixture
event is stored exactly once in effect, and the checkpoint never exceeds
the highest fully committed ledger.

### F-02 — Handler retries are not deduplicated

**Severity:** High (fictional example)

**What happens:** Delivery is at-least-once, so a handler can legitimately
see the same event twice: after a crash between handling and checkpointing,
or when a batch is retried. In the sample, the handler inserts a row and
sends a notification with no idempotency key, and the events table has no
unique constraint on the event ID. A retry therefore creates duplicate rows
and duplicate notifications.

**Why it matters:** Duplicates in a derived balance, payout list, or
notification stream are usually worse than a visible failure, because
downstream consumers cannot tell which copy is real.

**Reproduction (test environment):**

1. Process a fixture batch containing event `E`.
2. Force a retry of the same batch (for example, fail the checkpoint write
   once, or replay the same ledger range).
3. Inspect the events table and notification log. Expected in the faulty
   version: two rows and two notifications for `E`.

**Fix:** Make handling idempotent. Store a stable event identity (for
example contract ID, ledger, transaction hash, and event index, or the ID
supplied by the ingestion layer) with a unique constraint, and use
insert-on-conflict-do-nothing or an equivalent upsert. For external side
effects, send an idempotency key the receiver can deduplicate on, or record
the side effect in the same transaction as the event and dispatch from that
record.

**Verification:** Replay the same range twice; row counts and notification
counts are unchanged after the second pass.

### F-03 — Webhook payload serialisation drops or rejects some values

**Severity:** Medium (fictional example)

**What happens:** The sample webhook sender passes the decoded event object
directly to `JSON.stringify`. Values that JSON cannot represent natively —
for example `BigInt` amounts, `Map` entries from decoded contract data, or
byte arrays — either throw during serialisation or are silently converted
to empty objects. Depending on where the throw is caught, the event is
retried forever, dropped, or delivered with missing fields.

**Why it matters:** The failure depends on payload shape, so it can pass
testing with simple events and fail first on a real contract event with a
large integer amount or map-shaped data. A poison event can also block the
queue behind it if retries are unbounded.

**Reproduction (test environment):**

1. Build a sample payload containing a `BigInt` value and a `Map` value,
   matching shapes the decoder can produce.
2. Send it through the webhook serialisation path to a local receiver.
3. Observe the result. Expected in the faulty version: a serialisation
   error, or a received body with the map contents missing.

**Fix:** Define an explicit wire format for webhook payloads: convert
`BigInt` to string, `Map` to a plain object or entry array, and bytes to
hex or base64, in one tested serialiser. Decide and document the failure
policy for undeliverable events (bounded retries, then a dead-letter record
with an alert) so one bad payload cannot stall ingestion.

**Verification:** Round-trip tests for each value type the decoder can emit,
plus a receiver-side check that required fields are present and typed as
documented.

### F-04 — Backfill loads the full range into memory

**Severity:** Medium (fictional example)

**What happens:** The sample backfill fetches every event in the requested
ledger range into an in-memory array, then writes them out. Memory use grows
with the range, so a long backfill — exactly the situation after an outage —
can exhaust memory and crash, restarting the backfill from the beginning.

**Why it matters:** Recovery is when the system is already behind. A
backfill that cannot complete over the required range turns a recoverable
gap into manual data surgery.

**Reproduction (test environment):**

1. Run backfill over a small fixture range and record peak memory.
2. Double the range and record peak memory again.
3. Expected in the faulty version: peak memory roughly doubles, and no rows
   are written until the fetch phase completes.

**Fix:** Process backfill in bounded windows: fetch a window, write it,
advance the backfill checkpoint, then continue. Bound concurrency and batch
size in configuration, and make the backfill resumable from its own
checkpoint so a crash loses at most one window of work.

**Verification:** Peak memory stays roughly flat as the range grows, and
killing the backfill mid-run then restarting completes the range without
duplicates (with F-02 in place).

### F-05 — No gap detection if downtime exceeds RPC retention

**Severity:** Medium (fictional example)

**What happens:** Stellar RPC endpoints serve only a limited recent history
of events; the exact retention depends on the provider and configuration.
In the sample, nothing compares the stored checkpoint against the oldest
ledger the RPC endpoint can still serve, and there is no alert on checkpoint
lag. If the indexer is down longer than the retention window, restart
resumes from a checkpoint the RPC source can no longer fill, and the gap may
be skipped or fail obscurely depending on error handling.

**Why it matters:** The system appears to recover — it is running and
processing new ledgers — while a slice of history is permanently missing
from its database.

**Reproduction (tabletop, then test environment):**

1. Record the retention limit of the RPC endpoint in use, from the
   provider's documentation or by probing the oldest servable ledger.
2. In a test environment, set the checkpoint to a ledger older than that
   limit and start the indexer.
3. Observe whether it stops with a clear error, skips ahead silently, or
   retries forever. Expected in the faulty version: no explicit gap error
   and no alert.

**Fix:** On startup and periodically, compare checkpoint lag against a
conservative retention budget and alert well before the limit. If the
checkpoint is already older than the servable range, fail loudly with the
missing range in the error, and document the recovery path (for example an
archival data source or a provider with longer retention) before it is
needed. Record the assumed retention and its source in the runbook, since
it can change.

**Verification:** The stale-checkpoint test produces a clear, alerting error
naming the unrecoverable range, and a lag alert fires in a simulated
slow-consumer scenario.

## 6. Recommended fix order

Order is by risk removed per unit of work, for the fictional system above.
A real report gives the same table with effort estimates agreed against the
client's codebase.

| Order | Finding | Why here | Rough effort (sample) |
| --- | --- | --- | --- |
| 1 | F-01 checkpoint ordering | Stops silent loss on every crash or deploy | Small |
| 2 | F-02 idempotent handling | Makes retries and replay safe; required by F-01's fix | Small–medium |
| 3 | F-05 gap detection and lag alert | Cheap to add; converts silent gaps into visible incidents | Small |
| 4 | F-03 webhook serialiser | Prevents payload-shaped failures and queue stalls | Small–medium |
| 5 | F-04 windowed backfill | Needed before the next long recovery, not before normal operation | Medium |

Fixes 1 and 2 should land together: moving the checkpoint after the commit
(F-01) increases reprocessing, which is only safe once handling is
idempotent (F-02).

## 7. Positive observations (sample)

A real report also records what was checked and found sound, so the client
knows what not to disturb. In this fictional example:

- RPC errors are retried with backoff rather than crashing the process.
- The checkpoint is stored outside the container filesystem, so it survives
  redeploys.
- Handler errors are logged with the ledger and contract ID, which made the
  sample reproductions above straightforward to follow.

## 8. What is not covered

- **Not a security audit.** Authentication, authorisation, secret handling,
  dependency vulnerabilities, and infrastructure hardening are out of scope.
- **No guarantee against data loss.** The review lists risks and fixes
  found in one day from the material provided; it cannot prove a pipeline
  never loses events.
- **No smart-contract review.** Contract logic, event design, and on-chain
  correctness are not assessed.
- **No key handling.** The reviewer does not need, receive, or use private
  keys, seed phrases, or production credentials.
- **No hosting or operations.** The client hosts and operates everything;
  there is no 24/7 cover, on-call, or uptime guarantee.
- **No load or performance certification.** Throughput and latency are only
  discussed where they create a loss or recovery risk (for example F-04).
- **No recovery of already-lost data.** If a gap is found, the report can
  identify the affected range and options, but reconstructing history
  depends on archival sources outside this engagement.
- **No exactly-once side effects.** External systems (webhook receivers,
  payment rails, notifications) must deduplicate on an idempotency key; the
  review can specify that contract but cannot enforce it on third parties.
- **Code not provided is not reviewed.** Findings cover the ingestion path
  and material supplied for the day; adjacent services are noted only where
  they touch that path.

## 9. Deliverable and next steps

The deliverable for the $400 ingestion review is a written report in this
format: scope, method, evidence table, severity-rated findings with
reproduction steps, a recommended fix order, and explicit exclusions.
Implementation of the fixes is not included; it can be quoted separately, or
covered under the setup or monthly support options in the
[support terms](support-terms.md).

For a real engagement, the client confirms scope and provides the inputs in
section 2 before the review day. Payment terms, cancellation, and the other
support options are as stated in the [support terms](support-terms.md).

---

*End of sample. All names, systems, paths, and findings above are fictional
and illustrative.*
