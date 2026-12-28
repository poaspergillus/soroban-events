#!/usr/bin/env node

import {
  readFile
} from 'node:fs/promises';

import {
  Command
} from './cli-command.js';

import {
  SorobanEventStreamer,
  EventReplay,
  exportEventStream,
  decodeEvent,
  decodeSep41Event
} from './index.js';
import { compareEventIds } from './verify.js';

const packageJson =
  JSON.parse(
    await readFile(
      new URL(
        '../package.json',
        import.meta.url
      ),
      'utf8'
    )
  );

const program =
  new Command();

program
  .name('soroban-events')
  .description(
    'Soroban RPC event ingestion and streaming tools'
  )
  .version(
    packageJson.version
  );

program
  .command('health')
  .description(
    'Check whether an RPC HTTP endpoint is reachable'
  )
  .option(
    '--rpc <url>',
    'Soroban RPC URL'
  )
  .action(
    async options => {
      const rpc =
        options.rpc ??
        process.env.SOROBAN_RPC_URL;

      if (!rpc) {
        throw new Error(
          'RPC URL required: use --rpc <url> or SOROBAN_RPC_URL'
        );
      }

      const response =
        await fetch(
          rpc,
          {
            method: 'POST',
            headers: {
              'content-type':
                'application/json'
            },
            body: JSON.stringify({
              jsonrpc: '2.0',
              id: 1,
              method: 'getHealth',
              params: {}
            })
          }
        );

      process.stdout.write(
        JSON.stringify(
          {
            ok: response.ok,
            status: response.status,
            statusText: response.statusText
          },
          null,
          2
        ) + '\n'
      );

      if (!response.ok) {
        process.exitCode = 1;
      }
    }
  );


program
  .command('status')
  .description(
    'Show Soroban RPC health and ledger retention status'
  )
  .option(
    '--rpc <url>',
    'Soroban RPC URL'
  )
  .action(
    async options => {
      const rpc =
        options.rpc ??
        process.env.SOROBAN_RPC_URL;

      if (!rpc) {
        throw new Error(
          'RPC URL required: use --rpc <url> or SOROBAN_RPC_URL'
        );
      }

      const streamer =
        new SorobanEventStreamer(rpc);

      const status =
        await streamer.checkRpcHealth();

      process.stdout.write(
        JSON.stringify(
          status,
          null,
          2
        ) + '\n'
      );

      if (!status.healthy) {
        process.exitCode = 1;
      }
    }
  );

program
  .command('doctor')
  .description('Check RPC health, retention and checkpoint gap')
  .option('--rpc <url>', 'Soroban RPC URL')
  .option('--checkpoint-ledger <ledger>', 'Last processed ledger')
  .action(async options => {
    const rpc = options.rpc ?? process.env.SOROBAN_RPC_URL;
    if (!rpc) throw new Error('RPC URL required: use --rpc <url> or SOROBAN_RPC_URL');
    const streamer = new SorobanEventStreamer(rpc);
    const report = await streamer.doctor({
      checkpointLedger: options.checkpointLedger == null
        ? null
        : parseCliLedger(options.checkpointLedger, 'checkpoint-ledger')
    });
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
    if (!report.ok) process.exitCode = 1;
  });

program
  .command('backfill')
  .description(
    'Backfill Soroban events for a ledger range'
  )
  .option(
    '--rpc <url>',
    'Soroban RPC URL'
  )
  .option(
    '--start <ledger>',
    'First ledger'
  )
  .option(
    '--end <ledger>',
    'Last ledger'
  )
  .option(
    '--format <format>',
    'Output format: jsonl or csv',
    'jsonl'
  )
  .option(
    '--output <file>',
    'Write output to a file instead of stdout'
  )
  .action(
    async options => {
      const rpc =
        options.rpc ??
        process.env.SOROBAN_RPC_URL;

      if (!rpc) {
        throw new Error(
          'RPC URL required: use --rpc <url> or SOROBAN_RPC_URL'
        );
      }

      const startLedger =
        parseCliLedger(
          options.start,
          'start'
        );

      const endLedger =
        parseCliLedger(
          options.end,
          'end'
        );

      if (endLedger < startLedger) {
        throw new Error(
          'end must be greater than or equal to start'
        );
      }

      const streamer =
        new SorobanEventStreamer(rpc);

      let count = 0;
      async function* windowedEvents() {
        for (let start = startLedger; start <= endLedger; start += 9500) {
          const events = await streamer.getEventsWindowed({
            startLedger: start,
            endLedger: Math.min(start + 9499, endLedger),
            limit: null
          });
          for (const event of events) { count++; yield event; }
        }
      }
      await writeCliOutput(
        exportEventStream(windowedEvents(), { format: options.format }),
        options.output
      );
      process.stderr.write(`backfill: ${count} events\n`);
    }
  );

program
  .command('replay')
  .description(
    'Replay Soroban events for a ledger range'
  )
  .option(
    '--rpc <url>',
    'Soroban RPC URL'
  )
  .option(
    '--start <ledger>',
    'First ledger'
  )
  .option(
    '--end <ledger>',
    'Last ledger'
  )
  .option(
    '--format <format>',
    'Output format: jsonl or csv',
    'jsonl'
  )
  .option(
    '--output <file>',
    'Write output to a file instead of stdout'
  )
  .action(
    async options => {
      const rpc =
        options.rpc ??
        process.env.SOROBAN_RPC_URL;

      if (!rpc) {
        throw new Error(
          'RPC URL required: use --rpc <url> or SOROBAN_RPC_URL'
        );
      }

      const startLedger =
        parseCliLedger(
          options.start,
          'start'
        );

      const endLedger =
        parseCliLedger(
          options.end,
          'end'
        );

      if (endLedger < startLedger) {
        throw new Error(
          'end must be greater than or equal to start'
        );
      }

      const streamer =
        new SorobanEventStreamer(rpc);

      const replay =
        new EventReplay(streamer);

      let count = 0;
      const queue = [];
      let notify = null;
      let done = false;
      const runPromise = replay.run({
        startLedger,
        endLedger,
        onEvent: event => { count++; queue.push(event); notify?.(); }
      }).finally(() => { done = true; notify?.(); });
      async function* replayEvents() {
        while (!done || queue.length > 0) {
          if (queue.length === 0) {
            await new Promise(resolve => { notify = resolve; });
          }
          while (queue.length > 0) yield queue.shift();
        }
        await runPromise;
      }
      await writeCliOutput(
        exportEventStream(replayEvents(), { format: options.format }),
        options.output
      );
      process.stderr.write(`replay: ${count} events\n`);
    }
  );

program
  .command('verify')
  .description('Compare RPC events in a ledger range with stored event IDs (one per line)')
  .option('--rpc <url>', 'Soroban RPC URL')
  .option('--contract <id>', 'Contract ID to filter')
  .option('--from <ledger>', 'Start ledger (inclusive)')
  .option('--to <ledger>', 'End ledger (exclusive)')
  .option('--ids-file <path>', 'File with stored event IDs, one per line')
  .action(async options => {
    const rpc = options.rpc ?? process.env.SOROBAN_RPC_URL;
    const from = Number(options.from), to = Number(options.to);
    if (!rpc || !Number.isSafeInteger(from) || !Number.isSafeInteger(to) || to <= from || !options.idsFile) {
      console.error('verify requires --rpc, --from, --to (exclusive, > from), --ids-file');
      process.exitCode = 3; return;
    }
    const streamer = new SorobanEventStreamer(rpc);
    const health = await streamer.getHealth();
    if (health.oldestLedger != null && from < health.oldestLedger) {
      console.log(JSON.stringify({ok:false,status:'unverifiable',reason:'range older than RPC retention',oldestLedger:health.oldestLedger}));
      process.exitCode = 2; return;
    }
    const filters = options.contract ? [{type:'contract',contractIds:[options.contract]}] : [];
    const events = await streamer.getEventsWindowed({startLedger:from,endLedger:to-1,filters,limit:null});
    const stored = (await readFile(options.idsFile,'utf8')).split('\n').map(x=>x.trim()).filter(Boolean);
    const report = compareEventIds(events.map(e=>e.id), stored);
    console.log(JSON.stringify(report,null,2));
    process.exitCode = report.ok ? 0 : 1;
  });

program
  .command('watch')
  .description('Live tail decoded contract events')
  .option('--rpc <url>', 'Soroban RPC URL (default testnet)')
  .option('--contract <id>', 'Contract ID to filter')
  .option('--network <name>', 'testnet or mainnet')
  .action(async options => {
    const rpc = options.rpc ?? process.env.SOROBAN_RPC_URL ??
      (options.network === 'mainnet'
        ? 'https://mainnet.sorobanrpc.com'
        : 'https://soroban-testnet.stellar.org');
    const streamer = new SorobanEventStreamer(rpc);
    const latest = await streamer.getLatestLedger();
    const filters = options.contract
      ? [{ type: 'contract', contractIds: [options.contract] }]
      : [];
    const controller = new AbortController();
    process.on('SIGINT', () => controller.abort());
    console.error(`watching from ledger ${latest} on ${rpc} (Ctrl+C to stop)`);
    for await (const event of streamer.stream({
      startLedger: latest, filters, signal: controller.signal
    })) {
      const decoded = decodeEvent(event);
      const sep41 = decodeSep41Event(decoded);
      console.log(JSON.stringify(sep41 ?? decoded));
    }
  });

program
  .command('latest')
  .description(
    'Fetch the latest Soroban ledger'
  )
  .option(
    '--rpc <url>',
    'Soroban RPC URL'
  )
  .action(
    async options => {
      const rpc =
        options.rpc ??
        process.env.SOROBAN_RPC_URL;

      if (!rpc) {
        throw new Error(
          'RPC URL required: use --rpc <url> or SOROBAN_RPC_URL'
        );
      }

      const response =
        await fetch(
          rpc,
          {
            method: 'POST',
            headers: {
              'content-type':
                'application/json'
            },
            body: JSON.stringify({
              jsonrpc: '2.0',
              id: 1,
              method: 'getLatestLedger',
              params: {}
            })
          }
        );

      const body =
        await response.text();

      let parsed;

      try {
        parsed =
          JSON.parse(body);
      } catch {
        throw new Error(
          `RPC returned non-JSON response (HTTP ${response.status})`
        );
      }

      const rpcError =
        parsed &&
        parsed.error;

      if (
        response.ok === false ||
        rpcError
      ) {
        process.stdout.write(
          JSON.stringify(
            rpcError ?? {
              status: response.status,
              statusText: response.statusText
            },
            null,
            2
          ) + '\n'
        );

        process.exitCode = 1;
      } else {
        const sequence =
          parsed &&
          parsed.result &&
          parsed.result.sequence;

        if (
          sequence === undefined
        ) {
          throw new Error(
            'RPC response did not contain result.sequence'
          );
        }

        process.stdout.write(
          `${sequence}\n`
        );
      }
    }
  );


function parseCliLedger(value, name) {
  if (
    value == null ||
    value === ''
  ) {
    throw new Error(
      `--${name} <ledger> is required`
    );
  }

  const ledger =
    Number(value);

  if (
    !Number.isSafeInteger(ledger) ||
    ledger < 1
  ) {
    throw new Error(
      `--${name} must be a positive safe integer`
    );
  }

  return ledger;
}

async function writeCliOutput(
  output,
  filename
) {
  if (!filename) {
    for await (const chunk of output) {
      process.stdout.write(chunk);
    }
    return;
  }

  const { createWriteStream } = await import('node:fs');
  const stream = createWriteStream(filename, 'utf8');
  try {
    for await (const chunk of output) {
      if (!stream.write(chunk)) {
        await new Promise(resolve => stream.once('drain', resolve));
      }
    }
  } finally {
    stream.end();
  }
}

try {
  await program.parse(
    process.argv
  );
} catch (error) {
  process.stderr.write(
    `${error?.message ?? error}\n`
  );

  process.exitCode = 1;
}
