import { createServer } from 'node:http';
import { SorobanEventStreamer, prometheusMetrics } from 'soroban-events';
const streamer = new SorobanEventStreamer({ rpcUrl: process.env.RPC_URL || 'https://soroban-testnet.stellar.org' });
createServer((req, res) => {
  if (req.url === '/metrics') { res.setHeader('content-type', 'text/plain'); res.end(prometheusMetrics(streamer.metrics)); }
  else { res.statusCode = 404; res.end(); }
}).listen(process.env.PORT || 9464, () => console.log('metrics on /metrics'));
